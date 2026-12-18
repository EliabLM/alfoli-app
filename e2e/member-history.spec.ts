import { expect, test, type Page } from '@playwright/test';
import { createDb } from '../src/server/db';
import {
  closeReconciliation,
  createMember,
  listFunds,
  listMoneyAccounts,
  openReconciliation,
  recordIncome,
  reverseEntry,
  setMemberActive,
} from '../src/server/treasury';
import { expectNoSidewaysScroll } from './layout';
import { attemptTag, enterAsNewPastor, registerChurch, signInAndAccept } from './own-church';

async function seedMembers(email: string, tag: string) {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id: userId } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    const fundId = (await listFunds(db, userId)).find((fund) => fund.kind === 'GENERAL')!.id;
    const accountId = (await listMoneyAccounts(db, userId)).find((account) => account.name === 'Efectivo')!.id;
    const give = (memberId: string, incomeClass: 'TITHE' | 'OFFERING', amount: string, date: string, concept = '') =>
      recordIncome(db, userId, { date, concept, amount, fundId, incomeClass, accountId, memberId });
    const names = { both: `Historial${tag} Ruiz`, reversed: `Anulado${tag} Soto`, nothing: `Nada${tag} Lara`, gone: `Gone${tag} Mora` };
    const both = await createMember(db, userId, { name: names.both, type: 'PERSON' });
    const reversed = await createMember(db, userId, { name: names.reversed, type: 'FAMILY' });
    const gone = await createMember(db, userId, { name: names.gone, type: 'COMPANY' });
    await createMember(db, userId, { name: names.nothing, type: 'PERSON' });
    await give(both.id, 'TITHE', '150.000', '2026-11-15');
    await give(both.id, 'TITHE', '200.000', '2026-12-06');
    await give(both.id, 'OFFERING', '35.500', '2026-12-06', 'Para el techo');
    await give(reversed.id, 'TITHE', '80.000', '2026-11-22');
    const mistaken = await give(reversed.id, 'OFFERING', '500.000', '2026-12-06');
    await give(gone.id, 'TITHE', '40.000', '2026-11-20');
    const { id: reconciliationId } = await openReconciliation(db, userId, new Date('2026-12-08T20:00:00Z'));
    await closeReconciliation(db, userId, { reconciliationId, attendeeIds: [userId] });
    await reverseEntry(db, userId, mistaken.id, { reason: 'Se anotó dos veces.' }, new Date('2026-12-07T15:00:00Z'));
    await give(both.id, 'TITHE', '10.000', '2026-12-20');
    await setMemberActive(db, userId, gone.id, false);
    return names;
  } finally {
    await db.$disconnect();
  }
}

const lineOf = (page: Page, text: string) =>
  page.getByRole('listitem').or(page.getByRole('row')).filter({ hasText: text }).filter({ visible: true });

const totals = (page: Page) => page.getByRole('group', { name: 'Totales' });

async function openFromList(page: Page, name: string) {
  await page.goto(`/miembros?buscar=${encodeURIComponent(name)}`);
  await lineOf(page, name).getByRole('link').first().click();
  await expect(page).toHaveURL(/\/miembros\/[0-9a-f-]{36}\?buscar=/);
  await page.goto(`${page.url()}&anio=todos`);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

async function readEverything(page: Page, names: Awaited<ReturnType<typeof seedMembers>>, canWrite: boolean, shot: (name: string) => Promise<void>) {
  await openFromList(page, names.both);
  await expect(page.getByText('Persona', { exact: true })).toBeVisible();
  await expect(page.getByText('Activo', { exact: true })).toBeVisible();
  await expect(lineOf(page, '$150.000')).toContainText('Diezmo');
  await expect(lineOf(page, '$150.000')).toContainText('Efectivo');
  await expect(lineOf(page, '$35.500')).toContainText('Ofrenda');
  await expect(lineOf(page, '$35.500')).toContainText('Para el techo');
  await expect(lineOf(page, '$10.000')).toContainText('Pendiente');
  await expect(lineOf(page, '$150.000').getByRole('link', { name: /^Quincena del/ })).toHaveAttribute('href', /\/conciliacion\//);
  await expect(totals(page)).toContainText('Diezmos$360.000');
  await expect(totals(page)).toContainText('Ofrendas$35.500');
  await expect(totals(page)).toContainText('Total$395.500');
  await expect(page.getByRole('button', { name: 'Editar' })).toHaveCount(canWrite ? 1 : 0);
  await expectNoSidewaysScroll(page);
  await shot('con-diezmos-y-ofrendas');

  await page.getByRole('link', { name: 'Volver a Miembros' }).click();
  await expect(page).toHaveURL(/\/miembros\?buscar=/);
  await expect(page.getByRole('searchbox', { name: 'Buscar por nombre o apellido' })).toHaveValue(names.both);

  await openFromList(page, names.reversed);
  await expect(lineOf(page, '$500.000')).toContainText('Anulado');
  await expect(lineOf(page, '$500.000')).toContainText('pendiente de conciliar');
  await expect(totals(page)).toContainText('Ofrendas$0');
  await expect(totals(page)).toContainText('Total$80.000');
  await expectNoSidewaysScroll(page);
  await shot('con-un-anulado');

  await openFromList(page, names.nothing);
  await expect(page.getByText(`Todavía no hay diezmos ni ofrendas con el nombre de ${names.nothing}.`)).toBeVisible();
  await expect(totals(page)).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await shot('sin-nada');

  await openFromList(page, names.gone);
  await expect(page.getByText('Desactivado', { exact: true })).toBeVisible();
  await expect(lineOf(page, '$40.000')).toContainText('Diezmo');
  await expectNoSidewaysScroll(page);
  await shot('desactivado');
}

test('the treasurer and the pastor open the history of a member from the list', async ({ page }, testInfo) => {
  test.slow();
  const tag = attemptTag(testInfo);
  const church = registerChurch('Historial', 'Rosa Historial', `${tag} ${Date.now()}`);
  const names = await seedMembers(church.email, tag);
  await signInAndAccept(page, church);

  await readEverything(page, names, true, (name) => page.screenshot({ path: testInfo.outputPath(`historial-tesorero-${name}.png`), fullPage: true }).then(() => undefined));

  await openFromList(page, names.both);
  await page.getByRole('button', { name: 'Editar' }).click();
  const dialog = page.getByRole('dialog', { name: 'Editar miembro' });
  await dialog.getByLabel('Nombre como va en el libro').fill(`${names.both} Mora`);
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('status')).toHaveText(/Cambios guardados/);
  await expect(page.getByRole('heading', { level: 1, name: `${names.both} Mora` })).toBeVisible();
  await expect(totals(page)).toContainText('Total$395.500');

  await page.goto('/miembros/00000000-0000-4000-8000-000000000000');
  await expect(page.getByRole('heading', { name: 'No encontramos esta página' })).toBeVisible();

  await page.goto('/miembros');
  await enterAsNewPastor(page, church);
  await readEverything(page, { ...names, both: `${names.both} Mora` }, false, (name) => page.screenshot({ path: testInfo.outputPath(`historial-pastor-${name}.png`), fullPage: true }).then(() => undefined));
});

test.describe('at 360 px', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('the history reads in cards without sideways scroll', async ({ page }, testInfo) => {
    test.slow();
    const tag = attemptTag(testInfo);
    const church = registerChurch('HistorialAngosto', 'Rosa Angosta', `${tag} ${Date.now()}`);
    const names = await seedMembers(church.email, tag);
    await signInAndAccept(page, church);

    await readEverything(page, names, true, (name) => page.screenshot({ path: testInfo.outputPath(`historial-tesorero-360-${name}.png`), fullPage: true }).then(() => undefined));
    await enterAsNewPastor(page, church);
    await readEverything(page, names, false, (name) => page.screenshot({ path: testInfo.outputPath(`historial-pastor-360-${name}.png`), fullPage: true }).then(() => undefined));
  });
});
