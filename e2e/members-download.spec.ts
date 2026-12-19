import { expect, test, type Page } from '@playwright/test';
import ExcelJS from 'exceljs';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { attemptTag, enterAsNewPastor, registerChurch, signInAndAccept } from './own-church';
import { closeSeed, MEMBER_NAMES, markClaim, seedManyMembers, seedMembers, turnOn, turnOnClaims } from './table-download-seed';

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
  const start = rows.findIndex((cells) => cells[0] === 'Nombre');
  return {
    name: download.suggestedFilename(),
    heading: rows.slice(0, start).map((cells) => cells[0]),
    headers: rows[start] as string[],
    body: rows.slice(start + 1, -1),
    totals: rows.at(-1)!,
  };
}

test('the treasurer downloads in Excel and prints the members the filters keep, behind its flag', async ({ page }, testInfo) => {
  test.slow();
  await stubPrint(page);
  const church = registerChurch('miembrosexcel', 'Lucía Miembros', attemptTag(testInfo));
  await signInAndAccept(page, church);
  const { familyId } = await seedMembers(church.email);

  await page.goto('/miembros?estado=activos');
  await expect(page.getByRole('heading', { name: 'Miembros', level: 1 })).toBeVisible();
  await expect(buttons(page)).toHaveCount(0);
  expect((await page.request.post('/miembros/descargar?estado=activos')).status()).toBe(404);

  await turnOn(church.email);
  await turnOnClaims(church.email);
  await markClaim(church.email, familyId);
  await page.goto('/miembros?estado=activos');
  await expect(excel(page)).toBeEnabled();
  await expect(printButton(page)).toBeEnabled();
  await expect(page.getByText('Reclamo en trámite').filter({ visible: true })).toHaveCount(1);
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('botones.png') });

  const file = await downloadFrom(page);
  expect(file.name).toBe(`${church.name.replace(/\s+/g, '-')}-Miembros.xlsx`);
  expect(file.heading.slice(0, 3)).toEqual([church.name, 'Miembros', 'Filtros: Activos']);
  expect(file.heading[3]).toMatch(/por Lucía Miembros, tesorero · 3 miembros\.$/);
  expect(file.headers).toEqual(['Nombre', 'Tipo', 'Diezmos', 'Último diezmo', 'Total', 'Estado', 'Reclamo en trámite']);
  expect(file.body.map((cells) => cells[0])).toEqual([MEMBER_NAMES.ana, MEMBER_NAMES.plain, MEMBER_NAMES.claim]);
  expect(file.body.map((cells) => cells[6] ?? null)).toEqual([null, null, 'Sí']);
  expect(file.totals[0]).toBe('Totales · 3 miembros');
  expect(file.totals[2]).toBe(3);
  expect(file.totals[4]).toBe(220_000);

  await printButton(page).click();
  await expect.poll(() => printed(page)).toBe(1);
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page).locator('header')).toContainText('Documento interno de la iglesia: contiene datos personales');
  await expect(sheet(page).getByRole('columnheader')).toHaveText(['Nombre', 'Tipo', 'Diezmos', 'Último diezmo', 'Total', 'Estado']);
  await expect(sheet(page).locator('tbody tr')).toHaveCount(3 + 1);
  await expect(sheet(page).getByText('(Reclamo en trámite)')).toBeVisible();
  await expect(sheet(page)).not.toContainText(MEMBER_NAMES.gone);
  await expect(sheet(page)).not.toContainText('Firma');
  await page.screenshot({ path: testInfo.outputPath('hoja-activos.png'), fullPage: true });
  await page.emulateMedia({ media: null, colorScheme: null });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));

  await page.goto('/miembros?buscar=rincon');
  await expect(excel(page)).toBeEnabled();
  const searched = await downloadFrom(page);
  expect(searched.heading[2]).toBe('Filtros: Búsqueda «rincon»');
  expect(searched.body.map((cells) => cells[0])).toEqual([MEMBER_NAMES.claim]);

  await goTo(page, 'Bitácora');
  await expect(page.getByRole('main').getByText('descargó la lista de Miembros en Excel').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole('main').getByText(/imprimi/i)).toHaveCount(0);
});

test('without the claim flag there is no claim column and no mark', async ({ page }, testInfo) => {
  test.slow();
  await stubPrint(page);
  const church = registerChurch('miembrosnoreclamo', 'Lucía Miembros', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await seedMembers(church.email);
  await turnOn(church.email);

  await page.goto('/miembros');
  await expect(excel(page)).toBeEnabled();
  const file = await downloadFrom(page);
  expect(file.headers).toEqual(['Nombre', 'Tipo', 'Diezmos', 'Último diezmo', 'Total', 'Estado']);
  expect(file.body).toHaveLength(4);

  await printButton(page).click();
  await expect.poll(() => printed(page)).toBe(1);
  await page.emulateMedia({ media: 'print' });
  await expect(sheet(page)).not.toContainText('Reclamo en trámite');
  await page.emulateMedia({ media: null });
});

test('the pastor downloads and prints the members too', async ({ page }, testInfo) => {
  test.slow();
  await stubPrint(page);
  const church = registerChurch('miembrospastor', 'Lucía Miembros', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await seedMembers(church.email);
  await turnOn(church.email);
  await enterAsNewPastor(page, church);

  await page.goto('/miembros?estado=desactivados');
  await expect(excel(page)).toBeEnabled();
  const { heading, body } = await downloadFrom(page);
  expect(heading[3]).toMatch(/ por Samuel Ortiz, pastor · 1 miembro\./);
  expect(body.map((cells) => cells[0])).toEqual([MEMBER_NAMES.gone]);

  await printButton(page).click();
  await expect.poll(() => printed(page)).toBe(1);
  await page.emulateMedia({ media: 'print' });
  await expect(sheet(page).locator('tbody tr')).toHaveCount(1 + 1);
  await page.emulateMedia({ media: null });
});

test('shows the limit of 5.000 with no file, and no download without results', async ({ page }, testInfo) => {
  test.slow();
  await stubPrint(page);
  const church = registerChurch('miembrostope', 'Lucía Miembros', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await seedMembers(church.email);
  await seedManyMembers(church.email);
  await turnOn(church.email);

  await page.goto('/miembros');
  await expect(excel(page)).toBeEnabled({ timeout: 30_000 });
  await excel(page).click();

  const message = 'Son 5.004 miembros; acote las fechas o los filtros para descargar hasta 5.000.';
  const alert = page.getByRole('alert').filter({ hasText: /acote/ });
  await expect(alert).toHaveText(message, { timeout: 30_000 });
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('tope.png') });

  await printButton(page).click();
  await expect(alert).toHaveText(message);
  expect(await printed(page)).toBe(0);

  await page.goto('/miembros?buscar=nadie-se-llama-asi');
  await expect(excel(page)).toBeDisabled();
  await expect(printButton(page)).toBeDisabled();
});
