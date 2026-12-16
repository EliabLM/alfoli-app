import { expect, test, type Page } from '@playwright/test';
import { fortnightOf, proposedTitle } from '../src/domain/reconciliation';
import { localDate } from '../src/domain/time';
import { createDb, type Db } from '../src/server/db';
import { closeReconciliation, listFunds, listMoneyAccounts, openReconciliation, recordIncome, reverseEntry } from '../src/server/treasury';
import { latestClosed } from './closed-list';
import { goTo } from './navigation';
import { attemptTag, enterAsNewPastor, registerChurch, signInAndAccept } from './own-church';

const openRegion = (page: Page) => page.getByRole('region', { name: /conciliación abierta/i });

test('el tesorero abre con un título propio, lo cambia y queda fijo al cerrar (issue 332)', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Título libre', 'Rosa Título', attemptTag(testInfo));
  await signInAndAccept(page, church);
  const proposal = proposedTitle(fortnightOf(localDate(new Date())));

  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  let dialog = page.getByRole('dialog', { name: 'Abrir conciliación' });
  await expect(dialog.getByLabel('Título')).toHaveValue(proposal);
  await expect(dialog.getByLabel('Título')).toBeFocused();

  await dialog.getByLabel('Título').fill('x'.repeat(81));
  await dialog.getByLabel('Título').press('Enter');
  await expect(dialog.getByRole('alert')).toHaveText('El título debe tener como máximo 80 caracteres.');
  await expect(dialog.getByLabel('Título')).toHaveValue('x'.repeat(81));
  await expect(openRegion(page)).toHaveCount(0);

  await dialog.getByLabel('Título').fill('Vigilia inventada');
  await dialog.getByLabel('Título').press('Enter');
  const open = openRegion(page);
  await expect(open.getByRole('heading', { name: 'Vigilia inventada', exact: true })).toBeVisible();

  await open.getByRole('button', { name: 'Cambiar título' }).click();
  dialog = page.getByRole('dialog', { name: 'Cambiar título' });
  await expect(dialog.getByLabel('Título')).toHaveValue('Vigilia inventada');
  await dialog.getByLabel('Título').fill('Junta inventada de diciembre');
  await dialog.getByLabel('Título').press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(open.getByRole('heading', { name: 'Junta inventada de diciembre', exact: true })).toBeVisible();

  await open.getByRole('button', { name: 'Borrar conciliación' }).click();
  const removal = page.getByRole('alertdialog', { name: 'Borrar conciliación' });
  await expect(removal.getByText('Junta inventada de diciembre', { exact: true })).toBeVisible();
  await removal.getByRole('button', { name: 'Cancelar' }).click();

  await goTo(page, 'Inicio');
  await expect(page.getByText('Junta inventada de diciembre').first()).toBeVisible();

  await page.goto('/bitacora');
  await expect(page.getByText(/cambió el título de una conciliación|Cambió el título de una conciliación|Título cambiado/).filter({ visible: true }).first()).toBeVisible();

  await goTo(page, 'Conciliar');
  await open.getByRole('button', { name: 'Cambiar título' }).click();
  dialog = page.getByRole('dialog', { name: 'Cambiar título' });
  await dialog.getByLabel('Título').fill('   ');
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(open.getByRole('heading', { name: proposal, exact: true })).toBeVisible();

  await open.getByRole('button', { name: 'Cambiar título' }).click();
  dialog = page.getByRole('dialog', { name: 'Cambiar título' });
  await dialog.getByLabel('Título').fill('Acta inventada del cierre');
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toHaveCount(0);

  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(openRegion(page)).toHaveCount(0);
  await expect(latestClosed(page)).toContainText('Acta inventada del cierre');
  await expect(page.getByRole('button', { name: 'Cambiar título' })).toHaveCount(0);
});

test('si se cierra mientras alguien escribe el título, lo dice y no lo cambia (issue 332)', async ({ page, context }, testInfo) => {
  const church = registerChurch('Título tarde', 'Rosa Tarde', attemptTag(testInfo));
  await signInAndAccept(page, church);

  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  await page.getByRole('dialog', { name: 'Abrir conciliación' }).getByLabel('Título').press('Enter');
  const open = openRegion(page);
  await open.getByRole('button', { name: 'Cambiar título' }).click();
  const dialog = page.getByRole('dialog', { name: 'Cambiar título' });
  await dialog.getByLabel('Título').fill('Tarde');

  const other = await context.newPage();
  await other.goto('/conciliacion');
  const there = openRegion(other);
  await there.getByRole('checkbox', { name: church.treasurer }).check();
  await there.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await other.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(there).toHaveCount(0);
  await other.close();

  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('La conciliación ya está cerrada: no se reabre.');

  await page.reload();
  await expect(latestClosed(page)).toContainText(proposedTitle(fortnightOf(localDate(new Date()))));
  await expect(page.getByText('Tarde', { exact: true })).toHaveCount(0);
});

test('el pastor ve el título sin el botón para cambiarlo (issue 332)', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Título pastor', 'Rosa Lectura', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await withTreasurer(church.email, (db, userId) => openReconciliation(db, userId, new Date(), { title: 'Junta que se lee' }));

  await enterAsNewPastor(page, church);
  await page.goto('/conciliacion');
  await expect(openRegion(page).getByRole('heading', { name: 'Junta que se lee', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cambiar título' })).toHaveCount(0);
});

async function withTreasurer<T>(email: string, work: (db: Db, userId: string) => Promise<T>): Promise<T> {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return await work(db, id);
  } finally {
    await db.$disconnect();
  }
}

const LONG = 'ReuniónExtraordinariaDeLaJuntaMinisterialInventadaDelMesDeDiciembre'.padEnd(79, 'x');
const FIRST = `${LONG}A`;
const SECOND = `${LONG}B`;

async function expectTitleInside(page: Page, path: string, title: string) {
  await page.goto(path);
  await expect(page.getByText(title).filter({ visible: true }).first(), path).toBeVisible();
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect.soft(sideways, path).toBeLessThanOrEqual(0);
  const outside = await page.evaluate((text) => {
    const found: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.textContent!.indexOf(text);
      const element = node.parentElement!;
      if (at < 0 || !element.checkVisibility() || element.closest('.sr-only, script, style')) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + text.length);
      for (let box: HTMLElement | null = element; box && box !== document.body; box = box.parentElement) {
        const style = getComputedStyle(box);
        if (style.textOverflow === 'ellipsis') break;
        if (style.display === 'inline' || style.display === 'contents') continue;
        const edge = box.getBoundingClientRect();
        const over = [...range.getClientRects()].some((line) => line.right > Math.min(edge.right, window.innerWidth) + 1);
        if (over) {
          found.push(`${box.tagName}.${box.className}`);
          break;
        }
      }
    }
    return found;
  }, title);
  expect.soft(outside, path).toEqual([]);
}

test('un título de 80 caracteres sin espacios cabe a 360 px donde se muestra (issue 332)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'celular', 'el ancho de 360 px es del celular');
  test.setTimeout(240_000);
  const church = registerChurch('Título largo', 'Rosa Larga', attemptTag(testInfo));
  await page.setViewportSize({ width: 360, height: 800 });
  await signInAndAccept(page, church);
  const today = localDate(new Date());

  const { offeringId, firstId, fundId } = await withTreasurer(church.email, async (db, userId) => {
    const funds = await listFunds(db, userId);
    const general = funds.find((fund) => fund.kind === 'GENERAL')!.id;
    const cash = (await listMoneyAccounts(db, userId)).find((account) => account.kind === 'CASH')!.id;
    const income = { date: today, fundId: general, accountId: cash };
    await recordIncome(db, userId, { ...income, concept: '', amount: '1.000.000', incomeClass: 'TITHE', anonymous: true });
    const offering = await recordIncome(db, userId, { ...income, concept: 'Ofrenda inventada', amount: '50.000', incomeClass: 'OFFERING' });
    const opened = await openReconciliation(db, userId, new Date(), { title: FIRST });
    return { offeringId: offering.id, firstId: opened.id, fundId: funds.find((fund) => fund.kind === 'TITHE_OF_TITHES')!.id };
  });

  await expectTitleInside(page, '/conciliacion', FIRST);
  await expectTitleInside(page, '/', FIRST);

  await withTreasurer(church.email, (db, userId) => closeReconciliation(db, userId, { reconciliationId: firstId, attendeeIds: [userId] }));

  for (const path of ['/conciliacion', `/conciliacion/${firstId}`, '/', '/libro', '/fondos', `/fondos/${fundId}`, '/bitacora']) {
    await expectTitleInside(page, path, FIRST);
  }

  const secondId = await withTreasurer(church.email, async (db, userId) => {
    await reverseEntry(db, userId, offeringId, { reason: 'Se registró dos veces' });
    const { id } = await openReconciliation(db, userId, new Date(), { title: SECOND });
    await closeReconciliation(db, userId, { reconciliationId: id, attendeeIds: [userId] });
    return id;
  });

  await expectTitleInside(page, `/conciliacion/${firstId}`, SECOND);
  await expectTitleInside(page, `/conciliacion/${secondId}`, FIRST);
  await expectTitleInside(page, `/conciliacion/${secondId}`, SECOND);

  await page.emulateMedia({ media: 'print' });
  await expectTitleInside(page, `/conciliacion/${firstId}`, FIRST);
  await expectTitleInside(page, `/conciliacion/${firstId}`, SECOND);
  await expectTitleInside(page, `/conciliacion/${secondId}`, FIRST);
});
