import { expect, test } from '@playwright/test';
import pg from 'pg';
import { findChurchOfUser } from '../src/server/churches';
import { createDb } from '../src/server/db';
import { flags } from '../src/server/flags';
import { expectNoSidewaysScroll } from './layout';
import { attemptTag, registerChurch } from './own-church';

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

const setPublicPages = (enabled: boolean) => flags.set(owner, { key: 'public-legal-pages', enabled, operator: 'e2e' });

async function fill(email: string, representative: string, city: string): Promise<string> {
  await asOwnerOf(
    email,
    `UPDATE churches SET nit = '900.123.456-7', city = $2, address = 'Carrera 1 # 2-3', phone = '606 555 0100', email = 'iglesia@ejemplo.test', representative = $3, contact = 'consultas@ejemplo.test' WHERE id = $1`,
    [city, representative],
  );
  return (await asOwnerOf<{ public_id: string }>(email, `SELECT public_id FROM churches WHERE id = $1`))[0].public_id;
}

test.beforeEach(() => setPublicPages(true));

test.afterAll(async () => {
  await setPublicPages(false);
  await owner.$disconnect();
});

test('the public pages give 404 while their flag is off, also the policy of a church that exists', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('publicapagada', 'Ana Publica', attemptTag(testInfo));
  const publicId = await fill(church.email, 'Pastor Apagado', 'Pereira');
  await setPublicPages(false);

  for (const path of ['/terminos', '/aviso-de-privacidad', `/p/${publicId}`]) {
    const answer = await page.goto(path);
    expect(answer?.status(), path).toBe(404);
  }
  await setPublicPages(true);
  expect((await page.goto(`/p/${publicId}`))?.status()).toBe(200);
});

test('anyone reads the terms and the notice of Alfolí with no session, no menu and no privacy notice', async ({ page }) => {
  await page.goto('/terminos');
  await expect(page).toHaveURL(/\/terminos$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Términos de servicio de Alfolí y contrato de transmisión de datos');
  const index = page.getByRole('navigation', { name: 'En esta página' });
  await expect(index.getByRole('link', { name: /^15\. Aceptación electrónica/ })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Principal' })).toHaveCount(0);
  await expect(page.getByText('alfoli@ejemplo.test').first()).toBeVisible();
  await expect(page.getByText('[por completar')).toHaveCount(0);
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  await index.getByRole('link', { name: /^15\. Aceptación electrónica/ }).click();
  await expect(page).toHaveURL(/#seccion-\d+$/);

  await page.goto('/aviso-de-privacidad');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Aviso de privacidad de Alfolí');
  await expect(page.getByRole('heading', { name: 'Política de tratamiento de datos personales de Alfolí' })).toBeVisible();
  await expect(page.getByText('Villa Ejemplo').first()).toBeVisible();
  await expect(page.getByText('[por completar')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await page.getByRole('contentinfo').getByRole('link', { name: 'Términos de servicio' }).click();
  await expect(page).toHaveURL(/\/terminos$/);
});

test('the policy of a church shows the data of that church and never of another, and is not indexed', async ({ page }, testInfo) => {
  test.slow();
  const tag = attemptTag(testInfo);
  const one = registerChurch('politicauno', 'Ana Uno', tag);
  const two = registerChurch('politicados', 'Ana Dos', tag);
  const idOne = await fill(one.email, 'Pastor Primero', 'Ciudad Primera');
  const idTwo = await fill(two.email, 'Pastor Segundo', 'Ciudad Segunda');
  expect(idOne).not.toBe(idTwo);

  await page.goto(`/p/${idOne}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Política de tratamiento de datos personales de ${one.name}`);
  const main = page.getByRole('main');
  await expect(main.getByText('Pastor Primero').first()).toBeVisible();
  await expect(main.getByText('Ciudad Primera').first()).toBeVisible();
  await expect(main.getByText('Pastor Segundo')).toHaveCount(0);
  await expect(main.getByText(two.name)).toHaveCount(0);
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(1);
  await expect(page.getByRole('navigation', { name: 'En esta página' }).getByRole('link')).toHaveCount(12);
  await expect(page.getByRole('navigation', { name: 'Principal' })).toHaveCount(0);
  await expect(main.getByRole('link', { name: new RegExp(`/p/${idOne}$`) })).toBeVisible();
  await expectNoSidewaysScroll(page);

  await page.goto(`/p/${idTwo}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Política de tratamiento de datos personales de ${two.name}`);
  await expect(page.getByRole('main').getByText('Pastor Primero')).toHaveCount(0);
});

test('an unknown identifier and a church that is not active give the same 404', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('politicapendiente', 'Ana Pendiente', attemptTag(testInfo));
  const publicId = await fill(church.email, 'Pastor Pendiente', 'Pereira');

  const unknown = await page.goto('/p/zzzzzzzzzz');
  const unknownBody = await page.getByRole('main').innerText();
  await asOwnerOf(church.email, `UPDATE churches SET status = 'PENDING' WHERE id = $1`);
  const pending = await page.goto(`/p/${publicId}`);
  const pendingBody = await page.getByRole('main').innerText();
  const malformed = await page.goto('/p/no-es-un-identificador');

  expect([unknown?.status(), pending?.status(), malformed?.status()]).toEqual([404, 404, 404]);
  expect(pendingBody).toBe(unknownBody);
  await expect(page.getByRole('heading', { name: 'No encontramos esta página' })).toBeVisible();
  await expect(page.getByText('Pastor Pendiente')).toHaveCount(0);
});
