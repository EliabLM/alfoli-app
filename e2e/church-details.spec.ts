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

async function turnOn(email: string): Promise<void> {
  await flags.set(owner, { key: 'church-details', enabled: true, churchId: await churchIdOf(email), operator: 'e2e' });
}

async function setStatus(email: string, status: 'PENDING' | 'WITHDRAWN'): Promise<void> {
  const churchId = await churchIdOf(email);
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
    await client.query(
      `UPDATE churches SET status = $2::"ChurchStatus", withdrawn_at = CASE WHEN $2 = 'WITHDRAWN' THEN '2027-01-15T15:00:00-05:00'::timestamptz END WHERE id = $1`,
      [churchId, status],
    );
    await client.query('COMMIT');
  } finally {
    client.release();
    await pool.end();
  }
}

async function signIn(page: Page, church: ReturnType<typeof registerChurch>) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(church.email);
  await page.getByLabel('Clave').fill(church.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

const DETAILS = {
  city: 'Pereira',
  address: 'Carrera 1 # 2-3',
  phone: '606 555 0100',
  email: 'iglesia@ejemplo.test',
  representative: 'Pastor Ejemplo',
};

test.afterAll(async () => {
  await owner.$disconnect();
});

test('the treasurer fills in the details of the church, behind its flag', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('datos', 'Ana Datos', attemptTag(testInfo));
  await signInAndAccept(page, church);

  await page.goto('/iglesia');
  await expect(page.getByRole('heading', { name: 'No encontramos esta página' })).toBeVisible();

  await turnOn(church.email);
  await page.goto('/');
  await goTo(page, 'Datos de la iglesia');
  await expect(page.getByRole('heading', { name: 'Datos de la iglesia', level: 1 })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Estado' })).toContainText('Activa');
  await expect(page.getByRole('region', { name: 'Estado' })).toContainText(/desde el \d{1,2} de \w+ de 20\d\d/);
  await expect(page.getByText(/Falta el contacto para consultas y reclamos/)).toBeVisible();

  await page.getByLabel('Ciudad').fill('');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Escriba la ciudad de la iglesia.');

  await page.getByLabel('Ciudad').fill(DETAILS.city);
  await page.getByLabel('Dirección').fill(DETAILS.address);
  await page.getByLabel('Teléfono').fill(DETAILS.phone);
  await page.getByLabel('Correo', { exact: true }).fill(DETAILS.email);
  await page.getByLabel('Representante legal o pastor responsable').fill(DETAILS.representative);
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('status')).toHaveText(/Se guardaron los datos de la iglesia\./);

  await page.reload();
  await expect(page.getByLabel('Ciudad')).toHaveValue(DETAILS.city);
  await expect(page.getByLabel('NIT (opcional)')).toHaveValue('');
  await expect(page.getByText(/Falta el contacto para consultas y reclamos/)).toBeVisible();

  await page.getByLabel('Contacto para consultas y reclamos (opcional)').fill('tesoreria@ejemplo.test');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('status')).toHaveText(/Se guardaron los datos de la iglesia\./);
  await page.reload();
  await expect(page.getByText(/Falta el contacto para consultas y reclamos/)).toHaveCount(0);

  await goTo(page, 'Bitácora');
  await expect(page.getByRole('main').getByText('cambió los datos de la iglesia').filter({ visible: true }).first()).toBeVisible();
});

test('the pastor sees the details of the church and cannot change them', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('datospastor', 'Ana Datos', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await turnOn(church.email);
  await enterAsNewPastor(page, church);

  await goTo(page, 'Datos de la iglesia');
  await expect(page.getByRole('heading', { name: 'Datos de la iglesia', level: 1 })).toBeVisible();
  await expect(page.getByText('Usted consulta los datos de la iglesia. Los cambia la tesorera.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Datos' })).toContainText(church.name);
  await expect(page.getByRole('button', { name: 'Guardar cambios' })).toHaveCount(0);
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
});

test('a church in review sees only its screen, with no menu', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('revision', 'Ana Revision', attemptTag(testInfo));
  await setStatus(church.email, 'PENDING');

  await signIn(page, church);

  await expect(page.getByRole('heading', { name: 'Su iglesia está en revisión' })).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await page.goto('/libro');
  await expect(page.getByRole('heading', { name: 'Su iglesia está en revisión' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'Salir' }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('a withdrawn church sees that it no longer uses Alfolí and when its data is deleted', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('retirada', 'Ana Retirada', attemptTag(testInfo));
  await setStatus(church.email, 'WITHDRAWN');

  await signIn(page, church);

  await expect(page.getByRole('heading', { name: `${church.name} ya no usa Alfolí` })).toBeVisible();
  await expect(page.getByText('La iglesia dejó Alfolí el 15 de enero de 2027.')).toBeVisible();
  await expect(page.getByText(/Sus datos se borran el 14 de febrero de 2027\./)).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
});
