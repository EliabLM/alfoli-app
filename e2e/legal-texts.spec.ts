import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { findChurchOfUser } from '../src/server/churches';
import { createDb } from '../src/server/db';
import { flags } from '../src/server/flags';
import { expectNoSidewaysScroll } from './layout';
import { goTo, signOut } from './navigation';
import { attemptTag, registerChurch } from './own-church';

const owner = createDb(process.env.DATABASE_URL!);

type TestChurch = ReturnType<typeof registerChurch>;

async function churchIdOf(email: string): Promise<string> {
  const user = await owner.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  return (await findChurchOfUser(owner, user.id))!.id;
}

async function asOwnerOf(email: string, sql: string, params: unknown[] = []): Promise<void> {
  const churchId = await churchIdOf(email);
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
    await client.query(sql, [churchId, ...params]);
    await client.query('COMMIT');
  } finally {
    client.release();
    await pool.end();
  }
}

async function prepare(kind: string, treasurer: string, tag: string): Promise<TestChurch> {
  const church = registerChurch(kind, treasurer, tag);
  await flags.set(owner, { key: 'legal-texts', enabled: true, churchId: await churchIdOf(church.email), operator: 'e2e' });
  await asOwnerOf(
    church.email,
    `UPDATE churches SET nit = '900.123.456-7', city = 'Pereira', address = 'Carrera 1 # 2-3', phone = '606 555 0100', email = 'iglesia@ejemplo.test', representative = 'Pastor Ejemplo' WHERE id = $1`,
  );
  return church;
}

async function signIn(page: Page, church: Pick<TestChurch, 'email' | 'password'>) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(church.email);
  await page.getByLabel('Clave').fill(church.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

async function acceptAll(page: Page) {
  await expect(page).toHaveURL(/\/privacidad$/);
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await page.getByRole('button', { name: 'Aceptar y continuar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

test.afterAll(async () => {
  await owner.$disconnect();
});

test('the treasurer accepts the three texts, each with its own checkbox, and finds them in Más', async ({ page }, testInfo) => {
  test.slow();
  const church = await prepare('textos', 'Ana Textos', attemptTag(testInfo));
  await signIn(page, church);

  await expect(page).toHaveURL(/\/privacidad$/);
  await expect(page.getByRole('heading', { name: 'Antes de empezar' })).toBeVisible();
  await expect(page.getByText(/provisional/i)).toHaveCount(0);
  await expect(page.getByRole('checkbox')).toHaveCount(3);
  await expectNoSidewaysScroll(page);

  await page.getByRole('button', { name: /Leer el texto completo.*Aviso de privacidad de Iglesia/ }).click();
  const reader = page.getByRole('dialog');
  await expect(reader).toContainText('Pastor Ejemplo');
  await expect(reader).toContainText('NIT 900.123.456-7');
  await reader.getByRole('button', { name: 'Volver' }).click();
  await expect(reader).toHaveCount(0);
  await page.getByRole('button', { name: /Leer el texto completo.*Términos de servicio/ }).click();
  await expect(reader).toContainText('alfoli@ejemplo.test, 601 000 0000, Carrera 9 # 8-7');
  await reader.getByRole('button', { name: 'Volver' }).click();

  await page.goto('/');
  await expect(page).toHaveURL(/\/privacidad$/);
  await page.getByRole('checkbox').first().check();
  await page.getByRole('button', { name: 'Aceptar y continuar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Falta marcar' })).toHaveText('Falta marcar: Aviso de privacidad de Alfolí; Aviso de privacidad de la iglesia.');
  await expect(page.locator('section[data-invalid="true"]')).toHaveCount(2);
  await expect(page).toHaveURL(/\/privacidad$/);
  await expectNoSidewaysScroll(page);

  await page.getByRole('checkbox').nth(1).check();
  await page.getByRole('checkbox').nth(2).check();
  await page.getByRole('button', { name: 'Aceptar y continuar' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: church.name })).toBeVisible();

  await goTo(page, 'Miembros');
  await expect(page.getByRole('link', { name: 'Descargar plantilla de autorización' })).toHaveCount(0);
  expect((await page.request.get('/privacidad/plantilla')).status()).toBe(404);

  await goTo(page, 'Textos legales');
  await expect(page.getByRole('heading', { name: 'Textos legales', level: 1 })).toBeVisible();
  await expect(page.getByText(/Aceptado el .* · versión 1/)).toHaveCount(2);
  await expect(page.getByText(/Aceptado el .* · versión 2/)).toHaveCount(1);
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  await goTo(page, 'Bitácora');
  const noted = page
    .getByRole('main')
    .getByRole('listitem')
    .or(page.getByRole('row'))
    .filter({ hasText: /aceptó un texto legal/i });
  await expect(noted).toHaveCount(3);
  await expect(noted.filter({ hasText: 'Términos de servicio y contrato de transmisión · versión 1' })).toHaveCount(1);
});

test('when one text changes, only that one is asked again', async ({ page }, testInfo) => {
  test.slow();
  const church = await prepare('un-texto', 'Ana Cambio', attemptTag(testInfo));
  await signIn(page, church);
  await acceptAll(page);
  await signOut(page);
  await asOwnerOf(
    church.email,
    `UPDATE privacy_acceptances SET text_version = '0', notice_version = 'ALFOLI_NOTICE:0' WHERE church_id = $1 AND text_type = 'ALFOLI_NOTICE'`,
  );

  await signIn(page, church);

  await expect(page).toHaveURL(/\/privacidad$/);
  await expect(page.getByRole('heading', { name: 'Cambió un texto' })).toBeVisible();
  await expect(page.getByText('Versión nueva', { exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(1);
  await expect(page.getByText(/Aceptado el .* · versión 1/)).toHaveCount(1);
  await expect(page.getByText(/Aceptado el .* · versión 2/)).toHaveCount(1);
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Aceptar la versión nueva' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Falta marcar' })).toHaveText('Falta marcar: Aviso de privacidad de Alfolí.');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Aceptar la versión nueva' }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: church.name })).toBeVisible();
});

test('the pastor reads the three texts without accepting anything and finds them again in Más', async ({ page }, testInfo) => {
  test.slow();
  const church = await prepare('pastor-textos', 'Ana Pastor', attemptTag(testInfo));
  await signIn(page, church);
  await acceptAll(page);

  await goTo(page, 'Equipo');
  await page.getByRole('button', { name: 'Invitar a un pastor' }).filter({ visible: true }).click();
  const invite = page.getByRole('dialog', { name: 'Invitar a un pastor' });
  await invite.getByLabel('Correo del pastor').fill(`pastor-de-${church.email}`);
  await invite.getByRole('button', { name: 'Crear invitación' }).click();
  const ready = page.getByRole('dialog', { name: 'Invitación lista' });
  const link = await ready.getByLabel('Enlace de la invitación').inputValue();
  await ready.getByRole('button', { name: 'Listo' }).click();
  await signOut(page);
  await page.goto(link);
  await page.getByLabel('Su nombre').fill('Samuel Ortiz');
  await page.getByLabel('Cree una clave').fill('clave-del-pastor-1');
  await page.getByRole('button', { name: 'Crear clave y entrar' }).click();

  await expect(page).toHaveURL(/\/privacidad$/);
  await expect(page.getByRole('heading', { name: 'Textos de Alfolí y de su iglesia' })).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByText(/Usted no acepta nada/)).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Entendido' }).click();

  await expect(page).toHaveURL(/\/$/);
  await page.goto('/libro');
  await expect(page).toHaveURL(/\/libro$/);
  await goTo(page, 'Textos legales');
  await expect(page.getByRole('heading', { name: 'Textos legales', level: 1 })).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Aceptar|Entendido/ })).toHaveCount(0);
});

test('with the flag off the church keeps the provisional notice and has no legal texts', async ({ page }, testInfo) => {
  const church = registerChurch('sin-flag', 'Ana Sin Flag', attemptTag(testInfo));
  await signIn(page, church);

  await expect(page).toHaveURL(/\/privacidad$/);
  await expect(page.getByText('Texto provisional')).toBeVisible();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Aceptar y continuar' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/textos-legales');
  await expect(page.getByRole('heading', { name: 'No encontramos esta página' })).toBeVisible();
});
