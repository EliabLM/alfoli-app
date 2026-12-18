import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { createDb } from '../src/server/db';
import { createMember, inChurchOf, listFunds, listMoneyAccounts } from '../src/server/treasury';
import { expectNoSidewaysScroll } from './layout';
import { attemptTag, enterAsNewPastor, registerChurch, signInAndAccept } from './own-church';

async function seed(email: string, tag: string) {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id: userId } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    const fundId = (await listFunds(db, userId)).find((fund) => fund.kind === 'GENERAL')!.id;
    const accountId = (await listMoneyAccounts(db, userId)).find((account) => account.name === 'Efectivo')!.id;
    const name = `Filtro${tag} Vega`;
    const member = await createMember(db, userId, { name, type: 'PERSON' });
    const give = (incomeClass: 'TITHE' | 'OFFERING', date: string, amount: string, concept = '') => ({
      id: randomUUID(),
      type: 'INCOME' as const,
      incomeClass,
      memberId: member.id,
      date: new Date(`${date}T00:00:00Z`),
      concept: concept || (incomeClass === 'TITHE' ? 'Diezmo' : 'Ofrenda'),
      amount,
      fundId,
      accountId,
      recordedBy: userId,
    });
    const crowd = Array.from({ length: 32 }, (_, index) => give('TITHE', `2026-03-${String(index % 28 + 1).padStart(2, '0')}`, '1000.00'));
    await inChurchOf(db, userId, ({ tx, churchId }) =>
      tx.entry.createMany({
        data: [
          give('TITHE', '2025-12-10', '60000.00'),
          give('TITHE', '2026-10-31', '80000.00'),
          give('TITHE', '2026-11-01', '150000.00'),
          give('TITHE', '2026-11-30', '200000.00'),
          give('OFFERING', '2026-11-15', '35500.00', 'Para el techo'),
          ...crowd,
        ].map((entry) => ({ ...entry, churchId })),
      }),
    );
    return name;
  } finally {
    await db.$disconnect();
  }
}

const year = (page: Page) => page.getByRole('combobox', { name: 'Año' });
const month = (page: Page) => page.getByRole('combobox', { name: 'Mes' });
const totals = (page: Page) => page.getByRole('group', { name: 'Totales' });
const lines = (page: Page) => page.getByRole('region', { name: 'Diezmos y ofrendas' }).locator('li, tbody tr').filter({ visible: true });
const only = (page: Page, text: string) => page.getByText(text, { exact: true }).filter({ visible: true });

async function filterWholeJourney(page: Page, name: string, shot: (label: string) => Promise<void>) {
  await page.goto(`/miembros?buscar=${encodeURIComponent(name)}`);
  await page.getByRole('link', { name }).filter({ visible: true }).first().click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(year(page)).toHaveValue(String(new Date().getFullYear()));

  await page.goto(`${page.url().split('?')[0]}?anio=2026`);
  await month(page).selectOption('11');
  await expect(page).toHaveURL(/anio=2026&mes=11/);
  await expect(totals(page)).toContainText('Diezmos$350.000');
  await expect(totals(page)).toContainText('Ofrendas$35.500');
  await expect(totals(page)).toContainText('Total$385.500');
  await expect(page.getByRole('heading', { name: 'Totales de noviembre de 2026' })).toBeVisible();
  await expect(lines(page)).toHaveCount(3);
  await expectNoSidewaysScroll(page);
  await shot('con-resultados');

  await month(page).selectOption('10');
  await expect(totals(page)).toContainText('Total$80.000');
  await expect(lines(page)).toHaveCount(1);

  await month(page).selectOption('7');
  await expect(only(page, 'No hay diezmos ni ofrendas en julio de 2026.')).toBeVisible();
  await expect(totals(page)).toContainText('Total$0');
  await expect(lines(page)).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await shot('vacio');
  await page.getByRole('button', { name: 'Ver todo el año' }).click();
  await expect(month(page)).toHaveValue('todos');
  await expect(page).toHaveURL(/anio=2026$/);
  await expect(lines(page)).toHaveCount(30);

  await month(page).selectOption('3');
  await expect(only(page, '30 de 32 líneas')).toBeVisible();
  await expect(totals(page)).toContainText('Total$32.000');
  await expect(page.getByText(/De las 32 líneas de marzo de 2026, no solo de las 30 que se ven/)).toBeVisible();
  await expectNoSidewaysScroll(page);
  await shot('cargar-mas');
  await page.getByRole('button', { name: 'Cargar más' }).click();
  await expect(lines(page)).toHaveCount(32);
  await expect(only(page, '32 líneas. No hay más.')).toBeVisible();

  await year(page).selectOption('todos');
  await expect(month(page)).toBeDisabled();
  await expect(page).toHaveURL(/anio=todos/);
  await expect(totals(page)).toContainText('Total$557.500');
  await expect(page.getByRole('heading', { name: 'Totales desde siempre' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await shot('todos-los-anios');

  await page.goto(`${page.url().split('?')[0]}?anio=2025&mes=12`);
  await expect(year(page)).toHaveValue('2025');
  await expect(month(page)).toHaveValue('12');
  await expect(totals(page)).toContainText('Total$60.000');

  await page.goto(`${page.url().split('?')[0]}?anio=abc&mes=99`);
  await expect(year(page)).toHaveValue(String(new Date().getFullYear()));
  await expect(month(page)).toHaveValue('todos');
}

test('the treasurer and the pastor filter the history of a member by year and month', async ({ page }, testInfo) => {
  test.slow();
  const tag = attemptTag(testInfo);
  const church = registerChurch('FiltroHistorial', 'Rosa Filtro', `${tag} ${Date.now()}`);
  const name = await seed(church.email, tag);
  await signInAndAccept(page, church);
  const shot = (who: string) => (label: string) =>
    page.screenshot({ path: testInfo.outputPath(`filtro-${who}-${label}.png`), fullPage: true }).then(() => undefined);

  await filterWholeJourney(page, name, shot('tesorero'));
  await page.goto('/miembros');
  await enterAsNewPastor(page, church);
  await filterWholeJourney(page, name, shot('pastor'));
  await expect(page.getByRole('button', { name: 'Editar' })).toHaveCount(0);
});

test.describe('at 360 px', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('the filter fits in 360 px without sideways scroll', async ({ page }, testInfo) => {
    test.slow();
    const tag = attemptTag(testInfo);
    const church = registerChurch('FiltroAngosto', 'Rosa Angosta', `${tag} ${Date.now()}`);
    const name = await seed(church.email, tag);
    await signInAndAccept(page, church);

    await filterWholeJourney(page, name, (label) =>
      page.screenshot({ path: testInfo.outputPath(`filtro-360-${label}.png`), fullPage: true }).then(() => undefined),
    );
  });
});
