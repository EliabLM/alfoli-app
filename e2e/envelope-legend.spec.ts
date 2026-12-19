import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { findChurchOfUser } from '../src/server/churches';
import { createDb } from '../src/server/db';
import { flags } from '../src/server/flags';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { attemptTag, enterAsNewPastor, registerChurch, signInAndAccept } from './own-church';

const owner = createDb(process.env.DATABASE_URL!);

async function churchIdOf(email: string): Promise<string> {
  const user = await owner.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  return (await findChurchOfUser(owner, user.id))!.id;
}

async function asOwnerOf<T>(email: string, sql: string, params: unknown[] = []): Promise<T[]> {
  const churchId = await churchIdOf(email);
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
    const { rows } = await client.query(sql, [churchId, ...params]);
    await client.query('COMMIT');
    return rows as T[];
  } finally {
    client.release();
    await pool.end();
  }
}

async function prepare(kind: string, treasurer: string, tag: string, contact: string | null) {
  const church = registerChurch(kind, treasurer, tag);
  const churchId = await churchIdOf(church.email);
  for (const key of ['church-details', 'envelope-legend'] as const) {
    await flags.set(owner, { key, enabled: true, churchId, operator: 'e2e' });
  }
  await flags.set(owner, { key: 'public-legal-pages', enabled: true, operator: 'e2e' });
  await asOwnerOf(
    church.email,
    `UPDATE churches SET nit = '900.123.456-7', city = 'Pereira', address = 'Carrera 1 # 2-3', phone = '606 555 0100', email = 'iglesia@ejemplo.test', representative = 'Pastor Ejemplo', contact = $2 WHERE id = $1`,
    [contact],
  );
  const [{ public_id: publicId }] = await asOwnerOf<{ public_id: string }>(church.email, `SELECT public_id FROM churches WHERE id = $1`);
  return { church, publicId };
}

const lines = (page: Page) => page.getByRole('list', { name: 'Líneas de la leyenda' }).getByRole('listitem');

test.afterAll(async () => {
  await flags.set(owner, { key: 'public-legal-pages', enabled: false, operator: 'e2e' });
  await owner.$disconnect();
});

test('the treasurer finds the legend in Más, with the data of the church and the address of its policy', async ({ page }, testInfo) => {
  test.slow();
  const { church, publicId } = await prepare('leyenda', 'Ana Leyenda', attemptTag(testInfo), 'consultas@ejemplo.test');
  await signInAndAccept(page, church);

  await goTo(page, 'Leyenda del sobre');

  await expect(page).toHaveURL(/\/leyenda$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Leyenda del sobre' })).toBeVisible();
  await expect(lines(page)).toHaveCount(6);
  await expect(lines(page).nth(0)).toContainText(`${church.name}, NIT 900.123.456-7, Pereira, usará su nombre`);
  await expect(lines(page).nth(4)).toContainText(`Consultas: consultas@ejemplo.test, tel. 606 555 0100. Política completa: ${new URL(process.env.BETTER_AUTH_URL!).host}/p/${publicId}.`);
  await expect(page.getByText('Falta el contacto')).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  await page.getByRole('radio', { name: 'Sello · 4 líneas' }).check({ force: true });
  await expect(lines(page)).toHaveCount(3);
  await expectNoSidewaysScroll(page);
});

test('downloads the text, prints it and copies the address, and each use is in the log', async ({ page, context }, testInfo) => {
  test.slow();
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { church, publicId } = await prepare('leyendadescarga', 'Ana Leyenda', attemptTag(testInfo), 'consultas@ejemplo.test');
  await page.addInitScript(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => {
      (window as unknown as { printed: number }).printed += 1;
    };
  });
  await signInAndAccept(page, church);
  await goTo(page, 'Leyenda del sobre');

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar texto' }).click()]);
  expect(download.suggestedFilename()).toBe(`leyenda-sobre-${church.name.replace(/\s+/g, '-')}.txt`);
  const text = await readFile((await download.path())!, 'utf8');
  expect(text).toContain(`${church.name}, NIT 900.123.456-7, Pereira, usará su nombre`);
  expect(text).toContain(`/p/${publicId}`);
  expect(text.split('\n')).toHaveLength(8);
  await expect(page.getByRole('status')).toContainText('Se descargó');

  await page.getByRole('radio', { name: 'Sello · 4 líneas' }).check({ force: true });
  await page.getByRole('button', { name: 'Imprimir' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);

  await page.getByRole('region', { name: 'Dirección pública de su política' }).getByRole('button', { name: 'Copiar' }).click();
  await expect(page.getByRole('status')).toContainText('Se copió la dirección.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${process.env.BETTER_AUTH_URL!.replace(/\/+$/, '')}/p/${publicId}`);

  const [{ at }] = await asOwnerOf<{ at: Date | null }>(church.email, `SELECT legend_downloaded_at AS at FROM churches WHERE id = $1`);
  expect(at).not.toBeNull();
  await goTo(page, 'Bitácora');
  await expect(page.getByRole('main').getByText('descargó la leyenda del sobre').filter({ visible: true })).toHaveCount(2);
});

test('warns, without blocking, when the church has no contact for queries, and says where to fill it in', async ({ page }, testInfo) => {
  test.slow();
  const { church } = await prepare('leyendasincontacto', 'Ana Leyenda', attemptTag(testInfo), null);
  await signInAndAccept(page, church);
  await goTo(page, 'Leyenda del sobre');

  await expect(page.getByText('Falta el contacto para consultas: la línea 5 queda incompleta.')).toBeVisible();
  await expect(lines(page).nth(4)).toContainText('[por completar: contacto para consultas]');
  await expectNoSidewaysScroll(page);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar texto' }).click()]);
  expect(await readFile((await download.path())!, 'utf8')).toContain('[por completar: contacto para consultas]');

  await page.getByRole('link', { name: 'Completarlo' }).click();
  await expect(page).toHaveURL(/\/iglesia$/);
});

test('is hidden behind its flag and closed to the pastor, in the menu, the page and the download', async ({ page }, testInfo) => {
  test.slow();
  const { church } = await prepare('leyendapastor', 'Ana Leyenda', attemptTag(testInfo), 'consultas@ejemplo.test');
  await signInAndAccept(page, church);
  const body = { data: { kind: 'ENVELOPE', format: 'TEXT' } };

  await enterAsNewPastor(page, church);
  await page.goto('/mas');
  await expect(page.getByRole('main').getByRole('link', { name: 'Leyenda del sobre' })).toHaveCount(0);
  expect((await page.goto('/leyenda'))?.status()).toBe(404);
  const refused = await page.request.post('/leyenda/descargar', body);
  expect(refused.status()).toBe(403);
  expect((await refused.json()).error).toBe('Solo el tesorero puede hacer cambios.');

  await flags.set(owner, { key: 'envelope-legend', enabled: false, churchId: await churchIdOf(church.email), operator: 'e2e' });
  expect((await page.goto('/leyenda'))?.status()).toBe(404);
  expect((await page.request.post('/leyenda/descargar', body)).status()).toBe(404);
});
