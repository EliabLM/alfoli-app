import { randomUUID } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { createDb } from '../src/server/db';
import { inChurchOf, listFunds, listMinistries, listMoneyAccounts } from '../src/server/treasury';
import { expectNoSidewaysScroll } from './layout';
import { entryLine, isPhone } from './ledger-page';
import { registerChurch, signInAndAccept } from './own-church';

async function seed(email: string) {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id: userId } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    const fundId = (await listFunds(db, userId)).find((fund) => fund.kind === 'GENERAL')!.id;
    const ministryId = (await listMinistries(db, userId, { activeOnly: true }))[0].id;
    const accounts = await listMoneyAccounts(db, userId);
    const account = (name: string) => accounts.find((candidate) => candidate.name === name)!.id;
    const [cash, nequi] = [account('Efectivo'), account('Nequi del tesorero')];
    await inChurchOf(db, userId, ({ tx, churchId }) => {
      const base = (concept: string, date: string, pesos: number, accountId = cash) => ({
        id: randomUUID(),
        churchId,
        fundId,
        date: new Date(date),
        concept,
        amount: `${pesos}.00`,
        accountId,
        recordedBy: userId,
      });
      const offering = (concept: string, date: string, pesos: number) => ({
        ...base(concept, date, pesos),
        type: 'INCOME' as const,
        incomeClass: 'OFFERING' as const,
      });
      return tx.entry.createMany({
        data: [
          offering('Ofrenda de octubre', '2026-10-25', 100_000),
          ...Array.from({ length: 40 }, (_, index) => offering(`Ofrenda ${index}`, `2026-11-${String(1 + (index % 25)).padStart(2, '0')}`, 1_000)),
          ...Array.from({ length: 5 }, (_, index) => ({
            ...base(`Diezmo ${index}`, '2026-11-26', 2_000),
            type: 'INCOME' as const,
            incomeClass: 'TITHE' as const,
            anonymous: true,
          })),
          { ...base('Escobas de prueba', '2026-11-27', 5_000, nequi), type: 'EXPENSE' as const, ministryId },
          { ...base('Consignación de prueba', '2026-11-30', 7_000), type: 'ACCOUNT_TRANSFER' as const, toAccountId: nequi },
          offering('Ofrenda de diciembre', '2026-12-05', 9_000),
        ],
      });
    });
  } finally {
    await db.$disconnect();
  }
}

const summary = (page: Page) => page.getByRole('region', { name: 'Resumen del rango' });
const balances = (page: Page) => page.getByRole('region', { name: 'Saldos por cuenta' });
const note = (page: Page, text: string) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
const more = (page: Page) => page.getByRole('button', { name: 'Cargar más' });

async function expectFigures(page: Page, figures: Record<string, string>) {
  await expect(summary(page).getByRole('term')).toHaveText(Object.keys(figures));
  await expect(summary(page).getByRole('definition')).toHaveText(Object.values(figures));
}

async function inFilters(page: Page, name: string, pick: (place: Locator) => Promise<unknown>) {
  if (!isPhone(page)) {
    await page.getByRole('group', { name: 'Filtros del libro' }).getByRole('button', { name: new RegExp(`^${name}(:|$)`) }).click();
    const dialog = page.getByRole('dialog', { name, exact: true });
    await pick(dialog);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    return;
  }
  await page.getByRole('button', { name: /^Filtrar($|,)/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Filtrar el libro' });
  await pick(sheet);
  await expectNoSidewaysScroll(page);
  await sheet.getByRole('button', { name: /^(Ver |Sin resultados)/ }).click();
  await expect(sheet).toHaveCount(0);
}

const NOVEMBER = { 'Saldo antes': '$100.000', Ingresos: '+$50.000', Gastos: '−$5.000', 'Saldo al final': '$145.000' };
const ONLY_FILTERED = 'Cuenta solo lo filtrado. El saldo antes y al final salen con fechas y cuenta, sin más filtros.';

test('resumen del rango: by dates, kind and account, kept in the address and loaded by pages', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Rango', 'Rosa Rango', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await seed(church.email);

  await page.goto('/libro');
  await expect(balances(page)).toBeVisible();
  await expect(summary(page)).toHaveCount(0);

  await inFilters(page, 'Fechas', async (place) => {
    await place.getByLabel('Desde').fill('2026-11-01');
    await place.getByLabel('Hasta').fill('2026-11-30');
  });
  await expect(page).toHaveURL(/\/libro\?desde=2026-11-01&hasta=2026-11-30$/);
  await expect(note(page, '30 de 47 movimientos')).toBeVisible();
  await expect(summary(page).getByRole('heading', { name: '1 al 30 de noviembre de 2026' })).toBeVisible();
  await expectFigures(page, NOVEMBER);
  await expect(summary(page)).toContainText('Los gastos incluyen los traslados a los fondos.');
  await expect(balances(page)).toHaveCount(0);
  await expect(entryLine(page, 'Consignación de prueba')).toContainText('$145.000');
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('resumen-fechas.png') });

  await inFilters(page, 'Cuenta', async (place) => {
    if (isPhone(page)) await place.getByLabel('Cuenta', { exact: true }).selectOption({ label: 'Nequi del tesorero' });
    else await place.getByRole('button', { name: 'Nequi del tesorero', exact: true }).click();
  });
  await expectFigures(page, { 'Saldo antes': '$0', Ingresos: '+$7.000', Gastos: '−$5.000', 'Saldo al final': '$2.000' });
  await expect(summary(page)).toContainText('El saldo de cada línea sigue siendo el del libro completo.');
  await page.screenshot({ path: testInfo.outputPath('resumen-cuenta.png') });
  await page.getByRole('button', { name: 'Quitar el filtro Nequi del tesorero' }).click();

  await inFilters(page, 'Tipo', async (place) => {
    await place.getByRole('button', { name: 'Ofrenda', exact: true }).click();
    await place.getByRole('button', { name: 'Gasto', exact: true }).click();
  });
  await expect(page).toHaveURL(/tipo=ofrenda%2Cgasto/);
  const filtered = { Ingresos: '+$40.000', Gastos: '−$5.000' };
  await expectFigures(page, filtered);
  await expect(summary(page)).toContainText(ONLY_FILTERED);
  await expect(note(page, '30 de 41 movimientos')).toBeVisible();
  await expect(entryLine(page, 'Diezmo ')).toHaveCount(0);

  await page.reload();
  await expectFigures(page, filtered);
  await expect(note(page, '30 de 41 movimientos')).toBeVisible();
  await more(page).click();
  await expect(note(page, '41 movimientos con estos filtros.')).toBeVisible();
  await expect(entryLine(page, 'Ofrenda ')).toHaveCount(40);
  await expectFigures(page, filtered);
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('resumen-tipo.png') });

  await page.getByRole('button', { name: 'Quitar filtros' }).first().click();
  await expect(page).toHaveURL(/\/libro$/);
  await expect(summary(page)).toHaveCount(0);
  await expect(balances(page)).toBeVisible();
  await expect(more(page)).toBeVisible();
  await expect(note(page, '30 de 49 movimientos')).toBeVisible();
});
