import { expect, test, type Page } from '@playwright/test';
import ExcelJS from 'exceljs';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { attemptTag, enterAsNewPastor, registerChurch, signInAndAccept } from './own-church';
import { closeSeed, EXPENSES, NOVEMBER, seed, turnOn } from './table-download-seed';

const TOO_MANY = 'Son 6.214 movimientos; acote las fechas o los filtros para descargar hasta 5.000.';

test.afterAll(async () => {
  await closeSeed();
});

const buttons = (page: Page) => page.getByRole('group', { name: 'Sacar lo filtrado' });
const message = (page: Page) => page.getByRole('alert').filter({ hasText: /acote|No pudimos/ });
const excel = (page: Page) => buttons(page).getByRole('button', { name: 'Descargar Excel' });

async function downloadFrom(page: Page) {
  const [download] = await Promise.all([page.waitForEvent('download'), excel(page).click()]);
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile((await download.path())!);
  const rows: unknown[][] = [];
  book.worksheets[0].eachRow({ includeEmpty: true }, (row) => rows.push((row.values as unknown[]).slice(1)));
  const start = rows.findIndex((cells) => cells[0] === 'Fecha');
  return { name: download.suggestedFilename(), heading: rows.slice(0, start).map((cells) => cells[0]), body: rows.slice(start + 1, -1), totals: rows.at(-1)! };
}

test('the treasurer downloads in Excel everything the filters of the Libro keep, behind its flag', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('libroexcel', 'Lucía Descarga', attemptTag(testInfo));
  await signInAndAccept(page, church);
  const { youthId } = await seed(church.email);
  const filtered = `/libro?tipo=gasto&ministerio=${youthId}&${NOVEMBER}`;

  await page.goto(filtered);
  await expect(page.getByText(`30 de ${EXPENSES} movimientos`).filter({ visible: true }).first()).toBeVisible();
  await expect(buttons(page)).toHaveCount(0);
  expect((await page.request.post(`/libro/descargar?${NOVEMBER}`)).status()).toBe(404);

  await turnOn(church.email);
  await page.goto(filtered);
  await expect(excel(page)).toBeEnabled();
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('boton.png'), fullPage: false });

  const { name, heading, body, totals } = await downloadFrom(page);

  expect(name).toBe(`${church.name.replace(/\s+/g, '-')}-Libro-2026-11-01-a-2026-11-30.xlsx`);
  expect(heading.slice(0, 3)).toEqual([church.name, 'Libro', 'Filtros: Gastos · Jóvenes · 1 al 30 de noviembre de 2026']);
  expect(heading[3]).toMatch(new RegExp(`^Generada el .+ por Lucía Descarga, tesorero · ${EXPENSES} movimientos, de la más vieja a la más reciente\\.$`));
  expect(body).toHaveLength(EXPENSES);
  expect(body.map((cells) => cells[2])).not.toContain('Refrigerio de octubre');
  expect(totals[0]).toBe(`Totales · ${EXPENSES} movimientos`);
  await expect(page.getByRole('status').filter({ hasText: 'Se descargó' })).toContainText(`Se descargó ${name}.`);

  await goTo(page, 'Bitácora');
  await expect(page.getByRole('main').getByText('descargó el Libro en Excel').filter({ visible: true }).first()).toBeVisible();
});

test('the pastor downloads the filtered Libro too', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('libroexcelpastor', 'Lucía Descarga', attemptTag(testInfo));
  await signInAndAccept(page, church);
  const { youthId } = await seed(church.email);
  await turnOn(church.email);
  await enterAsNewPastor(page, church);

  await page.goto(`/libro?ministerio=${youthId}&${NOVEMBER}`);
  const { heading, body } = await downloadFrom(page);

  expect(heading[3]).toMatch(/ por Samuel Ortiz, pastor · 35 movimientos,/);
  expect(body).toHaveLength(EXPENSES);
});

test('shows that it is preparing, the error with a retry, the limit of 5.000, and no download without results', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('libroexcelestados', 'Lucía Descarga', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await seed(church.email);
  await turnOn(church.email);
  await page.goto(`/libro?${NOVEMBER}`);

  let answer: 'error' | 'limit' | 'slow' = 'limit';
  let release: () => void = () => {};
  const slow = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/libro/descargar**', async (route) => {
    if (answer === 'limit') {
      await route.fulfill({ status: 422, json: { error: TOO_MANY } });
      return;
    }
    if (answer === 'error') {
      await route.fulfill({ status: 500, json: { error: 'No pudimos preparar el archivo. Intente de nuevo.' } });
      return;
    }
    await slow;
    await route.continue();
  });

  await excel(page).click();
  await expect(message(page)).toHaveText(TOO_MANY);
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('tope.png') });

  answer = 'error';
  await excel(page).click();
  const failed = message(page);
  await expect(failed).toContainText('No pudimos preparar el archivo. Intente de nuevo.');
  await page.screenshot({ path: testInfo.outputPath('error.png') });

  answer = 'slow';
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    (async () => {
      await failed.getByRole('button', { name: 'Intentar de nuevo' }).click();
      const preparing = buttons(page).getByRole('button', { name: 'Preparando…' });
      await expect(preparing).toBeDisabled();
      await expectNoSidewaysScroll(page);
      await page.screenshot({ path: testInfo.outputPath('preparando.png') });
      release();
    })(),
  ]);
  await expect(page.getByRole('status').filter({ hasText: 'Se descargó' })).toContainText(`Se descargó ${download.suggestedFilename()}.`);
  await expect(message(page)).toHaveCount(0);

  await page.goto('/libro?desde=2025-01-01&hasta=2025-01-31');
  await expect(excel(page)).toBeDisabled();
});
