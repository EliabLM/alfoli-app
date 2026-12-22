import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { findChurchOfUser } from '../src/server/churches';
import { createDb } from '../src/server/db';
import { flags } from '../src/server/flags';
import { recordLegalAcceptance } from '../src/server/legal-texts';
import { enterChurch } from '../src/server/tenancy';
import { expectNoSidewaysScroll } from './layout';
import { attemptTag, registerChurch } from './own-church';

const owner = createDb(process.env.DATABASE_URL!);

async function identify(email: string): Promise<{ churchId: string; userId: string }> {
  const user = await owner.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  return { churchId: (await findChurchOfUser(owner, user.id))!.id, userId: user.id };
}

async function setStatus(churchId: string, status: 'PENDING' | 'WITHDRAWN'): Promise<void> {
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

test.afterAll(async () => {
  await owner.$disconnect();
});

test('a withdrawn church is told its Excel was delivered and the email to ask for reactivation, behind its flag', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('retirada-correo', 'Ana Retirada', attemptTag(testInfo));
  const { churchId } = await identify(church.email);
  await setStatus(churchId, 'WITHDRAWN');

  await signIn(page, church);

  await expect(page.getByRole('heading', { name: `${church.name} ya no usa Alfolí` })).toBeVisible();
  await expect(page.getByText(/Excel/)).toHaveCount(0);
  await expect(page.getByRole('link')).toHaveCount(0);

  await flags.set(owner, { key: 'church-details', enabled: true, churchId, operator: 'e2e' });
  await page.reload();

  await expect(page.getByText('Alfolí le entregó su libro completo en Excel.')).toBeVisible();
  await expect(page.getByText(/Sus datos se borran el 14 de febrero de 2027\. Si fue un error/)).toContainText('escribiendo a alfoli@ejemplo.test.');
  await expect(page.getByRole('link', { name: 'alfoli@ejemplo.test' })).toHaveAttribute('href', 'mailto:alfoli@ejemplo.test');
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
});

test('the treasurer of a church in review opens the three texts they accepted, with version and day', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('revision-textos', 'Ana Revision', attemptTag(testInfo));
  const { churchId, userId } = await identify(church.email);
  await setStatus(churchId, 'PENDING');

  await signIn(page, church);

  await expect(page.getByRole('heading', { name: 'Su iglesia está en revisión' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ver los textos que aceptó' })).toHaveCount(0);

  await flags.set(owner, { key: 'legal-texts', enabled: true, churchId, operator: 'e2e' });
  await owner.$transaction(async (tx) => {
    await enterChurch(tx, churchId);
    await recordLegalAcceptance(tx, { churchId, userId, types: ['TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE'], representsChurch: true });
  });
  await page.reload();

  await page.getByRole('button', { name: 'Ver los textos que aceptó' }).click();
  const list = page.getByRole('dialog', { name: 'Textos que aceptó' });
  await expect(list).toContainText('Términos de servicio y contrato de transmisión');
  await expect(list).toContainText('Aviso de privacidad de Alfolí');
  await expect(list).toContainText(`Aviso de privacidad de ${church.name}`);
  await expect(list.getByText(/^Versión 1 · Aceptado el \d{1,2} de \w+ de \d{4}$/)).toHaveCount(2);
  await expect(list.getByText(/^Versión 2 · Aceptado el \d{1,2} de \w+ de \d{4}$/)).toHaveCount(1);
  await expectNoSidewaysScroll(page);

  await list.getByRole('button', { name: /Leer el texto completo.*Aviso de privacidad de Alfolí/ }).click();
  await expect(page.getByRole('dialog', { name: 'Aviso de privacidad de Alfolí' })).toContainText('alfoli@ejemplo.test');
  await page.getByRole('button', { name: 'Volver' }).click();
  await expect(page.getByRole('dialog', { name: 'Textos que aceptó' })).toBeVisible();
});
