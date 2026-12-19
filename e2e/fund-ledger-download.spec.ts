import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import ExcelJS from 'exceljs';
import { createDb } from '../src/server/db';
import { inChurchOf } from '../src/server/treasury';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { attemptTag, enterAsNewPastor, registerChurch, signInAndAccept } from './own-church';
import { closeSeed, FUND_OUTFLOWS, NOVEMBER, seedFund, turnOn } from './table-download-seed';

const MOVEMENTS = FUND_OUTFLOWS + 1;

test.afterAll(async () => {
  await closeSeed();
});

const buttons = (page: Page) => page.getByRole('group', { name: 'Sacar lo filtrado' });
const excel = (page: Page) => buttons(page).getByRole('button', { name: 'Descargar Excel' });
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

async function downloadFrom(page: Page) {
  const [download] = await Promise.all([page.waitForEvent('download'), excel(page).click()]);
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile((await download.path())!);
  const rows: unknown[][] = [];
  book.worksheets[0].eachRow({ includeEmpty: true }, (row) => rows.push((row.values as unknown[]).slice(1)));
  const start = rows.findIndex((cells) => cells[0] === 'Fecha');
  return {
    name: download.suggestedFilename(),
    heading: rows.slice(0, start).map((cells) => cells[0]),
    headers: rows[start] as string[],
    body: rows.slice(start + 1, -2),
    totals: rows.at(-2)!,
    net: rows.at(-1)!,
  };
}

test('the treasurer downloads in Excel and prints what the filters of the Libro del fondo keep, behind its flag', async ({ page }, testInfo) => {
  test.slow();
  await stubPrint(page);
  const church = registerChurch('fondoexcel', 'Lucía Fondo', attemptTag(testInfo));
  await signInAndAccept(page, church);
  const { buildingId } = await seedFund(church.email);
  const fund = `/fondos/${buildingId}`;

  await page.goto(`${fund}?${NOVEMBER}`);
  await expect(page.getByRole('heading', { name: 'Protemplo inventado' })).toBeVisible();
  await expect(page.getByText(`${MOVEMENTS} movimientos`).filter({ visible: true }).first()).toBeVisible();
  await expect(buttons(page)).toHaveCount(0);
  expect((await page.request.post(`${fund}/descargar?${NOVEMBER}`)).status()).toBe(404);

  await turnOn(church.email);
  await page.goto(`${fund}?${NOVEMBER}`);
  await expect(excel(page)).toBeEnabled();
  await expect(printButton(page)).toBeEnabled();
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('botones.png') });

  const withBalance = await downloadFrom(page);
  expect(withBalance.name).toBe(`${church.name.replace(/\s+/g, '-')}-Protemplo-inventado-2026-11-01-a-2026-11-30.xlsx`);
  expect(withBalance.heading.slice(0, 3)).toEqual([church.name, 'Libro del fondo Protemplo inventado', 'Filtros: 1 al 30 de noviembre de 2026']);
  expect(withBalance.heading[3]).toMatch(new RegExp(`por Lucía Fondo, tesorero · ${MOVEMENTS} movimientos, de la más vieja a la más reciente\\.$`));
  expect(withBalance.headers.slice(0, 5)).toEqual(['Fecha', 'Concepto', 'Entra', 'Sale', 'Saldo']);
  expect(withBalance.body).toHaveLength(MOVEMENTS);
  expect(withBalance.body.map((cells) => cells[1])).toEqual(['Reparto de la quincena', ...Array.from({ length: FUND_OUTFLOWS }, (_, index) => `Cemento ${String(index + 1).padStart(2, '0')}`)]);
  expect(withBalance.totals[0]).toBe(`Totales · ${MOVEMENTS} movimientos`);
  expect(withBalance.net[0]).toBe('Neto (entra − sale)');

  await printButton(page).click();
  await expect.poll(() => printed(page)).toBe(1);
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page).locator('header')).toContainText('Libro del fondo Protemplo inventado');
  await expect(sheet(page).getByRole('columnheader')).toHaveText(['Fecha', 'Concepto', 'Entra', 'Sale', 'Saldo']);
  await expect(sheet(page).locator('tbody tr')).toHaveCount(MOVEMENTS + 2);
  await expect(sheet(page)).not.toContainText('Cuerdas del bajo');
  await expect(sheet(page)).not.toContainText('Pintura de diciembre');
  await expect(sheet(page)).not.toContainText('Firma');
  await page.screenshot({ path: testInfo.outputPath('hoja-con-saldo.png'), fullPage: true });
  await page.emulateMedia({ media: null, colorScheme: null });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));

  await page.goto(`${fund}?sentido=sale&${NOVEMBER}`);
  await expect(excel(page)).toBeEnabled();
  const outflows = await downloadFrom(page);
  expect(outflows.headers).not.toContain('Saldo');
  expect(outflows.heading[2]).toBe('Filtros: Sale · 1 al 30 de noviembre de 2026');
  expect(outflows.body).toHaveLength(FUND_OUTFLOWS);

  await printButton(page).click();
  await expect.poll(() => printed(page)).toBe(1);
  await page.emulateMedia({ media: 'print' });
  await expect(sheet(page).getByRole('columnheader')).toHaveText(['Fecha', 'Concepto', 'Entra', 'Sale']);
  await expect(sheet(page).locator('header')).toContainText('Sin columna Saldo: con estos filtros un saldo acumulado no significa nada.');
  await page.screenshot({ path: testInfo.outputPath('hoja-sin-saldo.png'), fullPage: true });
  await page.emulateMedia({ media: null });

  await goTo(page, 'Bitácora');
  await expect(page.getByRole('main').getByText('descargó el Libro del fondo en Excel').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole('main').getByText(/imprimi/i)).toHaveCount(0);
});

test('the pastor downloads and prints the Libro del fondo too, and another fund is not found', async ({ page }, testInfo) => {
  test.slow();
  await stubPrint(page);
  const church = registerChurch('fondoexcelpastor', 'Lucía Fondo', attemptTag(testInfo));
  await signInAndAccept(page, church);
  const { buildingId } = await seedFund(church.email);
  await turnOn(church.email);
  await enterAsNewPastor(page, church);

  await page.goto(`/fondos/${buildingId}?${NOVEMBER}`);
  await expect(excel(page)).toBeEnabled();
  const { heading, body } = await downloadFrom(page);
  expect(heading[3]).toMatch(/ por Samuel Ortiz, pastor · 13 movimientos,/);
  expect(body).toHaveLength(MOVEMENTS);

  await printButton(page).click();
  await expect.poll(() => printed(page)).toBe(1);
  await page.emulateMedia({ media: 'print' });
  await expect(sheet(page).locator('tbody tr')).toHaveCount(MOVEMENTS + 2);
  await page.emulateMedia({ media: null });

  expect((await page.request.post(`/fondos/${randomUUID()}/descargar`)).status()).toBe(404);
});

test('shows the limit of 5.000 with no file, and no download without results', async ({ page }, testInfo) => {
  test.slow();
  await stubPrint(page);
  const church = registerChurch('fondoexceltope', 'Lucía Fondo', attemptTag(testInfo));
  await signInAndAccept(page, church);
  const { buildingId } = await seedFund(church.email);
  await turnOn(church.email);
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id: userId } = await db.user.findUniqueOrThrow({ where: { email: church.email }, select: { id: true } });
    await inChurchOf(db, userId, ({ tx, churchId }) =>
      tx.fundEntry.createMany({
        data: Array.from({ length: 5_000 }, (_, index) => ({
          id: randomUUID(),
          churchId,
          fundId: buildingId,
          type: 'OUTFLOW' as const,
          date: new Date(Date.UTC(2026, 8, 1 + (index % 28))),
          concept: `Salida ${index}`,
          amount: '1000.00',
          recordedBy: userId,
        })),
      }),
    );
  } finally {
    await db.$disconnect();
  }
  await page.goto(`/fondos/${buildingId}`);
  await expect(excel(page)).toBeEnabled({ timeout: 30_000 });

  await excel(page).click();

  const alert = page.getByRole('alert').filter({ hasText: /acote/ });
  await expect(alert).toHaveText('Son 5.015 movimientos; acote las fechas o los filtros para descargar hasta 5.000.', { timeout: 30_000 });
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('tope.png') });

  await printButton(page).click();
  await expect(alert).toHaveText('Son 5.015 movimientos; acote las fechas o los filtros para descargar hasta 5.000.');
  expect(await printed(page)).toBe(0);

  await page.goto(`/fondos/${buildingId}?desde=2025-01-01&hasta=2025-01-31`);
  await expect(excel(page)).toBeDisabled();
  await expect(printButton(page)).toBeDisabled();
});
