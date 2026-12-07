import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { findChurchOfUser } from '../src/server/churches';
import { createDb } from '../src/server/db';
import { TEST_CHURCH } from './fixtures';
import { isPhone } from './ledger-page';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

/** A line of the log: an item of the day's list on a phone, a row of the table on a laptop. */
const line = (page: Page, text: string) => page.getByRole('main').getByRole('listitem').or(page.getByRole('row')).filter({ hasText: text });

test('the treasurer sees who did what, newest first, and what changed in each entry', async ({ page }, testInfo) => {
  // Both projects (laptop and celular) share one database: one name each.
  const tag = testInfo.project.name.replace(/\W+/g, '');
  const name = `Bitacora${tag} Mora`;
  await signIn(page);

  // The treasurer adds a member and changes its type: two entries of the log.
  await goTo(page, 'Miembros');
  await page.getByRole('button', { name: /^Agregar (el primer )?miembro$/ }).first().click();
  const form = page.getByRole('dialog', { name: 'Agregar miembro' });
  await form.getByLabel('Nombre como va en el libro').fill(name);
  await form.getByRole('radio', { name: 'Persona' }).check({ force: true });
  await form.getByRole('button', { name: 'Agregar miembro' }).click();
  await expect(page.getByRole('status')).toHaveText(/Miembro agregado/);
  await page.getByRole('listitem').or(page.getByRole('row')).filter({ hasText: name }).getByRole('button', { name: 'Editar' }).click();
  const edit = page.getByRole('dialog', { name: 'Editar miembro' });
  await edit.getByRole('radio', { name: 'Familia' }).check({ force: true });
  await edit.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('status')).toHaveText(/Cambios guardados/);

  await goTo(page, 'Bitácora');
  await expect(page.getByRole('heading', { name: 'Bitácora', level: 1 })).toBeVisible();
  await expect(page.getByText('Nada de aquí se puede borrar.')).toBeVisible();
  await expectNoSidewaysScroll(page);

  // Who, what and on what, with the member's name resolved from its id. Newest first.
  const edited = line(page, 'editó un miembro').filter({ hasText: name });
  const added = line(page, 'agregó un miembro').filter({ hasText: name });
  await expect(edited).toHaveCount(1);
  await expect(added).toHaveCount(1);
  await expect(edited).toContainText(TEST_CHURCH.treasurer.name);
  const [editedBox, addedBox] = [await edited.boundingBox(), await added.boundingBox()];
  expect(editedBox!.y).toBeLessThan(addedBox!.y);

  if (isPhone(page)) {
    // The list is by day; a row opens what changed, before struck out and after in bold.
    await expect(page.getByText(/^HOY · \d{1,2}-[A-Z]{3}-\d{4}$/).first()).toBeVisible();
    await edited.getByRole('link').click();
    await expect(page.getByRole('heading', { name: 'Miembro editado', level: 1 })).toBeVisible();
    await expect(page.getByText(`${TEST_CHURCH.treasurer.name} · Tesorero`)).toBeVisible();
    const change = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Tipo' });
    await expect(change.getByText('Persona')).toHaveCSS('text-decoration-line', 'line-through');
    await expect(change.getByText('Familia')).toBeVisible();
    await expectNoSidewaysScroll(page);
    await page.getByRole('link', { name: 'Volver a la bitácora' }).click();
    await expect(page.getByRole('heading', { name: 'Bitácora', level: 1 })).toBeVisible();

    // A new thing has no "before": it shows how it was left.
    await added.getByRole('link').click();
    await expect(page.getByRole('heading', { name: 'Miembro agregado', level: 1 })).toBeVisible();
    await expect(page.getByText('ANTES')).toHaveCount(0);
    await expect(page.getByRole('main').getByText('Persona')).toBeVisible();
  } else {
    // The table opens the same detail in place.
    await expect(page.getByRole('columnheader')).toHaveText(['CUÁNDO', 'QUIÉN', 'QUÉ HIZO', 'SOBRE QUÉ', 'QUÉ CAMBIÓ']);
    await expect(edited).toContainText('1 dato cambió: tipo');
    await edited.getByRole('button', { name: 'Ver antes y después' }).click();
    await expect(edited.getByRole('button', { name: 'Ocultar' })).toHaveAttribute('aria-expanded', 'true');
    await expect(edited.getByText('Persona', { exact: true })).toHaveCSS('text-decoration-line', 'line-through');
    await expect(edited.getByText('Familia', { exact: true })).toBeVisible();
    await added.getByRole('button', { name: 'Ver cómo quedó' }).click();
    await expect(added.getByText('Persona', { exact: true })).toBeVisible();
    await expectNoSidewaysScroll(page);
  }
});

test('the log shows a page at a time and loads the older entries on request', async ({ page }, testInfo) => {
  const tag = testInfo.project.name.replace(/\W+/g, '');

  // 35 entries of the test church, written as the app role inside its church.
  const db = createDb(process.env.DATABASE_URL_APP!);
  const user = await db.user.findUniqueOrThrow({ where: { email: TEST_CHURCH.treasurer.email }, select: { id: true } });
  const church = await findChurchOfUser(db, user.id);
  await db.$disconnect();
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL_APP, max: 1 });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [church!.id]);
    for (let n = 1; n <= 35; n++) {
      await client.query(
        `INSERT INTO audit_logs (id, church_id, user_id, action, entity, entity_id, after) VALUES ($1, $2, $3, 'fund.created', 'Fund', $4, $5)`,
        [randomUUID(), church!.id, user.id, randomUUID(), JSON.stringify({ name: `Fondo de ${tag} ${n}` })],
      );
    }
    await client.query('COMMIT');
  } finally {
    client.release();
    await pool.end();
  }

  await signIn(page);
  await goTo(page, 'Bitácora');
  await expect(page.getByRole('heading', { name: 'Bitácora', level: 1 })).toBeVisible();
  const lines = line(page, 'creó un fondo');
  await expect(lines).toHaveCount(30);
  await expect(line(page, `Fondo de ${tag} 35`)).toHaveCount(1);
  const oldest = page.getByText(`Fondo de ${tag} 1`, { exact: true }).filter({ visible: true });
  await expect(oldest).toHaveCount(0);

  await page.getByRole('button', { name: 'Ver días anteriores' }).click();
  await expect(lines.nth(34)).toBeVisible();
  await expect(oldest).toHaveCount(1);
  await expectNoSidewaysScroll(page);
});
