import { expect, test, type Page } from '@playwright/test';
import ExcelJS from 'exceljs';
import pg from 'pg';
import { findChurchOfUser } from '../src/server/churches';
import { createDb } from '../src/server/db';
import { flags } from '../src/server/flags';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { attemptTag, enterAsNewPastor, registerChurch, signInAndAccept } from './own-church';

const owner = createDb(process.env.DATABASE_URL!);

const SHEETS = ['Libro', 'Miembros', 'Fondos', 'Ministerios', 'Rubros', 'Cuentas', 'Conciliaciones', 'Salidas', 'Totales', 'Bitácora'];

async function churchIdOf(email: string): Promise<string> {
  const user = await owner.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  return (await findChurchOfUser(owner, user.id))!.id;
}

async function turnOn(email: string): Promise<void> {
  const churchId = await churchIdOf(email);
  for (const key of ['church-details', 'excel-export'] as const) {
    await flags.set(owner, { key, enabled: true, churchId, operator: 'e2e' });
  }
}

async function setStatus(email: string, status: 'PENDING' | 'WITHDRAWN'): Promise<void> {
  const churchId = await churchIdOf(email);
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
    await client.query(`UPDATE churches SET status = $2::"ChurchStatus" WHERE id = $1`, [churchId, status]);
    await client.query('COMMIT');
  } finally {
    client.release();
    await pool.end();
  }
}

const card = (page: Page) => page.getByRole('region', { name: 'Copia de todo en Excel' });

async function downloadFrom(page: Page) {
  const [download] = await Promise.all([page.waitForEvent('download'), card(page).getByRole('button', { name: 'Descargar Excel' }).click()]);
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile((await download.path())!);
  return { name: download.suggestedFilename(), book };
}

test.afterAll(async () => {
  await owner.$disconnect();
});

test('the treasurer downloads the copy of everything in Excel, behind its flag', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('excel', 'Ana Excel', attemptTag(testInfo));
  await signInAndAccept(page, church);

  expect((await page.request.post('/exportar')).status()).toBe(404);

  await turnOn(church.email);
  await page.goto('/');
  await goTo(page, 'Datos de la iglesia');
  await expect(card(page)).toContainText(/Se llama .+-\d{4}-\d{2}-\d{2}\.xlsx\./);
  await expectNoSidewaysScroll(page);

  const { name, book } = await downloadFrom(page);

  expect(name).toBe(`${church.name.replace(/\s+/g, '-')}-${new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })}.xlsx`);
  expect(book.worksheets.map((sheet) => sheet.name)).toEqual(SHEETS);
  expect(book.getWorksheet('Libro')!.getRow(1).values).toContain('Concepto');
  expect(book.getWorksheet('Cuentas')!.rowCount).toBeGreaterThan(1);
  await expect(page.getByRole('status')).toContainText(`Se descargó ${name}.`);

  await page.goto('/mas');
  await expect(card(page)).toBeVisible();
  await expectNoSidewaysScroll(page);

  await goTo(page, 'Bitácora');
  await expect(page.getByRole('main').getByText('descargó la copia en Excel').filter({ visible: true }).first()).toBeVisible();
});

test('the pastor downloads it too, and the download is in the log with his name', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('excelpastor', 'Ana Excel', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await turnOn(church.email);
  await enterAsNewPastor(page, church);

  await page.goto('/mas');
  await expect(card(page)).toBeVisible();
  const { book } = await downloadFrom(page);
  expect(book.worksheets.map((sheet) => sheet.name)).toEqual(SHEETS);

  await goTo(page, 'Bitácora');
  const row = page.getByRole('main').getByText('descargó la copia en Excel').filter({ visible: true }).first();
  await expect(row).toBeVisible();
  await expect(page.getByRole('main').getByText('Samuel Ortiz').filter({ visible: true }).first()).toBeVisible();
});

test('shows that it is preparing the file, the error with a retry, and a church in review cannot download', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('excelestados', 'Ana Excel', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await turnOn(church.email);
  await page.goto('/');
  await goTo(page, 'Datos de la iglesia');

  let fail = true;
  let release: () => void = () => {};
  const slow = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/exportar', async (route) => {
    if (fail) {
      fail = false;
      await route.fulfill({ status: 500, json: { error: 'No pudimos preparar el archivo. Intente de nuevo.' } });
      return;
    }
    await slow;
    await route.continue();
  });

  await card(page).getByRole('button', { name: 'Descargar Excel' }).click();
  await expect(card(page).getByRole('alert')).toHaveText('No pudimos preparar el archivo. Intente de nuevo.');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    (async () => {
      await card(page).getByRole('button', { name: 'Intentar de nuevo' }).click();
      const preparing = card(page).getByRole('button', { name: 'Preparando el archivo…' });
      await expect(preparing).toBeDisabled();
      await expectNoSidewaysScroll(page);
      release();
    })(),
  ]);
  await expect(page.getByRole('status')).toContainText(`Se descargó ${download.suggestedFilename()}.`);
  await expect(card(page).getByRole('alert')).toHaveCount(0);

  await setStatus(church.email, 'PENDING');
  await page.unroute('**/exportar');
  const refused = await page.request.post('/exportar');
  expect(refused.status()).toBe(403);
  expect(await refused.json()).toEqual({ error: 'Su iglesia está en revisión: todavía no puede registrar nada.' });
  await page.goto('/mas');
  await expect(page.getByRole('heading', { name: 'Su iglesia está en revisión' })).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});
