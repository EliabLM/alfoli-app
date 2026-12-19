import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { createDb } from '../src/server/db';
import { inChurchOf, listFunds, listMoneyAccounts } from '../src/server/treasury';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { attemptTag, enterAsNewPastor, registerChurch, signInAndAccept } from './own-church';
import { closeSeed, EXPENSES, NOVEMBER, seed, turnOn } from './table-download-seed';

const TOO_MANY = 'Son 5.037 movimientos; acote las fechas o los filtros para descargar hasta 5.000.';

test.afterAll(async () => {
  await closeSeed();
});

const buttons = (page: Page) => page.getByRole('group', { name: 'Sacar lo filtrado' });
const printButton = (page: Page) => buttons(page).getByRole('button', { name: 'Imprimir' });
const sheet = (page: Page) => page.getByRole('article', { name: 'Hoja impresa' });

async function stubPrint(page: Page) {
  await page.addInitScript(() => {
    const target = window as unknown as { printed: number };
    target.printed = 0;
    window.print = () => {
      target.printed += 1;
    };
  });
}

const printed = (page: Page) => page.evaluate(() => (window as unknown as { printed: number }).printed);

async function expectBlackAndWhite(page: Page) {
  const coloured = await page.evaluate(() =>
    [...document.querySelectorAll('article[data-print-sheet], article[data-print-sheet] *')].flatMap((element) => {
      const style = getComputedStyle(element);
      const painted = [style.color, style.backgroundColor];
      if (parseFloat(style.borderBottomWidth)) painted.push(style.borderBottomColor);
      return painted.filter((colour) => {
        const [red, green, blue, alpha] = colour.match(/[\d.]+/g)!.map(Number);
        return alpha !== 0 && !(colour.startsWith('rgb') && red === green && green === blue);
      });
    }),
  );
  expect(coloured).toEqual([]);
}

test('the treasurer prints everything the filters of the Libro keep, behind its flag, and leaves nothing in the Bitácora', async ({ page }, testInfo) => {
  test.slow();
  await stubPrint(page);
  const church = registerChurch('libroimprimir', 'Lucía Imprime', attemptTag(testInfo));
  await signInAndAccept(page, church);
  const { youthId } = await seed(church.email);
  const filtered = `/libro?tipo=gasto&ministerio=${youthId}&${NOVEMBER}`;

  await page.goto(filtered);
  await expect(page.getByText(`30 de ${EXPENSES} movimientos`).filter({ visible: true }).first()).toBeVisible();
  await expect(buttons(page)).toHaveCount(0);

  await turnOn(church.email);
  await page.goto(filtered);
  await expect(printButton(page)).toBeEnabled();
  await expectNoSidewaysScroll(page);

  await printButton(page).click();
  await expect.poll(() => printed(page)).toBe(1);
  await expect(sheet(page)).toBeHidden();

  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  await expect(sheet(page)).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page.getByRole('main')).toHaveCount(0);
  await expect(page.getByRole('button')).toHaveCount(0);
  const header = sheet(page).locator('header');
  await expect(header).toContainText(church.name);
  await expect(header.getByRole('heading', { name: 'Libro' })).toBeVisible();
  await expect(header).toContainText('Filtros: Gastos · Jóvenes · 1 al 30 de noviembre de 2026');
  await expect(header).toContainText('por Lucía Imprime, tesorero · 35 movimientos, de la más vieja a la más reciente.');
  await expect(header).toContainText('Sin columna Saldo: con estos filtros un saldo acumulado no significa nada.');
  await expect(header.getByText('Documento interno de la iglesia: contiene datos personales')).toBeVisible();
  await expect(sheet(page).getByRole('columnheader')).toHaveText(['Fecha', 'Concepto', 'Cuenta', 'Estado', 'Ingreso', 'Gasto']);
  const rows = sheet(page).locator('tbody tr');
  await expect(rows).toHaveCount(EXPENSES + 2);
  await expect(rows.nth(EXPENSES)).toContainText(`Totales · ${EXPENSES} movimientos`);
  await expect(rows.nth(EXPENSES + 1)).toContainText('Neto (ingresos − gastos): −$');
  await expect(sheet(page)).not.toContainText('Refrigerio de octubre');
  await expect(sheet(page)).not.toContainText('Ofrenda del culto');
  await expect(sheet(page)).not.toContainText('Firma');
  await expectBlackAndWhite(page);
  await page.screenshot({ path: testInfo.outputPath('hoja-gastos.png'), fullPage: true });
  await page.pdf({ path: testInfo.outputPath('hoja-gastos.pdf'), preferCSSPageSize: true });
  await page.emulateMedia({ media: null, colorScheme: null });

  await page.goto(`/libro?${NOVEMBER}`);
  await expect(page.getByRole('heading', { name: 'Movimientos' })).toBeVisible();
  await printButton(page).click();
  await expect.poll(() => printed(page)).toBe(1);
  await page.emulateMedia({ media: 'print' });
  await expect(sheet(page).getByRole('columnheader')).toHaveText(['Fecha', 'Concepto', 'Cuenta', 'Estado', 'Ingreso', 'Gasto', 'Saldo']);
  await expect(sheet(page).locator('tbody tr')).toHaveCount(EXPENSES + 1 + 2);
  await expect(sheet(page)).toContainText('Ofrenda del culto');
  await page.screenshot({ path: testInfo.outputPath('hoja-con-saldo.png'), fullPage: true });
  await page.emulateMedia({ media: null });

  await goTo(page, 'Bitácora');
  await expect(page.getByRole('main').getByText('descargó el Libro').filter({ visible: true })).toHaveCount(0);
});

test('the pastor prints the filtered Libro too, and the sheet goes away after printing', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('libroimprimirpastor', 'Lucía Imprime', attemptTag(testInfo));
  await signInAndAccept(page, church);
  const { youthId } = await seed(church.email);
  await turnOn(church.email);
  await enterAsNewPastor(page, church);
  await stubPrint(page);

  await page.goto(`/libro?ministerio=${youthId}&${NOVEMBER}`);
  await printButton(page).click();
  await expect.poll(() => printed(page)).toBe(1);
  await page.emulateMedia({ media: 'print' });

  await expect(sheet(page).locator('header')).toContainText('por Samuel Ortiz, pastor · 35 movimientos,');
  await expect(sheet(page).locator('tbody tr')).toHaveCount(EXPENSES + 2);

  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(sheet(page)).toHaveCount(0);
  await page.emulateMedia({ media: null });
});

test('shows the limit of 5.000 with no sheet, and no printing without results', async ({ page }, testInfo) => {
  test.slow();
  await stubPrint(page);
  const church = registerChurch('libroimprimirtope', 'Lucía Imprime', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await seed(church.email);
  await turnOn(church.email);
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id: userId } = await db.user.findUniqueOrThrow({ where: { email: church.email }, select: { id: true } });
    const fundId = (await listFunds(db, userId)).find((fund) => fund.kind === 'GENERAL')!.id;
    const accountId = (await listMoneyAccounts(db, userId)).find((account) => account.name === 'Efectivo')!.id;
    await inChurchOf(db, userId, ({ tx, churchId }) =>
      tx.entry.createMany({
        data: Array.from({ length: 5_000 }, (_, index) => ({
          id: randomUUID(),
          churchId,
          type: 'INCOME' as const,
          incomeClass: 'OFFERING' as const,
          date: new Date(Date.UTC(2026, 8, 1 + (index % 28))),
          concept: `Ofrenda ${index}`,
          amount: '1000.00',
          fundId,
          accountId,
          recordedBy: userId,
        })),
      }),
    );
  } finally {
    await db.$disconnect();
  }
  await page.goto('/libro');
  await expect(printButton(page).filter({ visible: true }).first()).toBeEnabled({ timeout: 30_000 });

  await printButton(page).filter({ visible: true }).first().click();

  const alert = page.getByRole('alert').filter({ hasText: /acote/ });
  await expect(alert).toHaveText(TOO_MANY, { timeout: 30_000 });
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('tope.png') });
  expect(await printed(page)).toBe(0);
  await expect(sheet(page)).toHaveCount(0);

  await page.goto('/libro?desde=2025-01-01&hasta=2025-01-31');
  await expect(printButton(page).filter({ visible: true }).first()).toBeDisabled();
});
