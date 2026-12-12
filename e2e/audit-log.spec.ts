import { randomUUID } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { findChurchOfUser } from '../src/server/churches';
import { createDb } from '../src/server/db';
import { TEST_CHURCH } from './fixtures';
import { isPhone } from './ledger-page';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

const line = (page: Page, text: string) => page.getByRole('main').getByRole('listitem').or(page.getByRole('row')).filter({ hasText: text });

test('the treasurer sees who did what, newest first, and what changed in each entry', async ({ page }, testInfo) => {
  const tag = testInfo.project.name.replace(/\W+/g, '');
  const name = `Bitacora${tag} Mora`;
  await signIn(page);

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

  const edited = line(page, 'editó un miembro').filter({ hasText: name });
  const added = line(page, 'agregó un miembro').filter({ hasText: name });
  await expect(edited).toHaveCount(1);
  await expect(added).toHaveCount(1);
  await expect(edited).toContainText(TEST_CHURCH.treasurer.name);
  const [editedBox, addedBox] = [await edited.boundingBox(), await added.boundingBox()];
  expect(editedBox!.y).toBeLessThan(addedBox!.y);

  if (isPhone(page)) {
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

    await added.getByRole('link').click();
    await expect(page.getByRole('heading', { name: 'Miembro agregado', level: 1 })).toBeVisible();
    await expect(page.getByText('ANTES')).toHaveCount(0);
    await expect(page.getByRole('main').getByText('Persona')).toBeVisible();
  } else {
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

  await page.getByRole('button', { name: 'Cargar más' }).click();
  await expect(lines.nth(34)).toBeVisible();
  await expect(oldest).toHaveCount(1);
  await expectNoSidewaysScroll(page);
});

type Seeded = { name: string; action: string; entity: string; at?: string };

async function logAs(email: string, records: Seeded[]) {
  const db = createDb(process.env.DATABASE_URL_APP!);
  const user = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  const church = await findChurchOfUser(db, user.id);
  await db.$disconnect();
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL_APP, max: 1 });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [church!.id]);
    for (const { name, action, entity, at } of records) {
      await client.query(
        `INSERT INTO audit_logs (id, church_id, user_id, action, entity, entity_id, after, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, coalesce($8, now()))`,
        [randomUUID(), church!.id, user.id, action, entity, randomUUID(), JSON.stringify({ name }), at ?? null],
      );
    }
    await client.query('COMMIT');
  } finally {
    client.release();
    await pool.end();
  }
}

async function filterTheLog(page: Page, pick: (place: Locator) => Promise<void>, field: string) {
  if (!isPhone(page)) {
    await page.getByRole('group', { name: 'Filtros de la bitácora' }).getByRole('button', { name: new RegExp(`^${field}(:|$)`) }).click();
    await pick(page.getByRole('dialog', { name: field, exact: true }));
    await page.getByRole('heading', { name: 'Bitácora', level: 1 }).click();
    return;
  }
  await page.getByRole('button', { name: /^Filtrar($|,)/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Filtrar la bitácora' });
  await pick(sheet);
  await expectNoSidewaysScroll(page);
  await sheet.getByRole('button', { name: /^(Ver |Sin resultados)/ }).click();
  await expect(sheet).toHaveCount(0);
}

const press = (name: string) => async (place: Locator) => place.getByRole('button', { name, exact: true }).click();

test('filtros de la bitácora: by dates, who and about what, kept in the address and loaded by pages', async ({ page }, testInfo) => {
  const church = registerChurch('Bitácora', 'Rosa Bitácora', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await logAs(church.email, [
    { name: 'Fondo de marzo', action: 'fund.created', entity: 'Fund', at: '2026-03-10T15:00:00Z' },
    ...Array.from({ length: 35 }, (_, n) => ({ name: `Fondo nuevo ${n + 1}`, action: 'fund.created', entity: 'Fund' })),
    { name: 'Miembro inventado', action: 'member.created', entity: 'Member' },
  ]);

  await page.goto('/bitacora');
  const records = page.getByRole('region', { name: 'Registros' });
  const lines = line(page, 'creó un fondo');
  const note = (text: string) => records.getByText(text, { exact: true }).filter({ visible: true }).first();
  await expect(note('30 de 39 registros')).toBeVisible();

  await filterTheLog(page, press('Fondos y salidas'), 'Sobre qué');
  await expect(page).toHaveURL(/\/bitacora\?sobre=fondos$/);
  await expect(note('30 de 36 registros')).toBeVisible();
  await expect(line(page, 'Miembro inventado')).toHaveCount(0);
  await filterTheLog(page, press('Rosa Bitácora'), 'Quién');
  await expect(page).toHaveURL(/quien=/);
  await page.reload();
  await expect(note('30 de 36 registros')).toBeVisible();
  await expect(records.getByRole('button', { name: 'Quitar el filtro Rosa Bitácora' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('bitacora-filtrada.png') });

  await records.getByRole('button', { name: 'Cargar más' }).click();
  await expect(note('36 registros con estos filtros.')).toBeVisible();
  await expect(lines).toHaveCount(36);
  await expect(line(page, 'Fondo de marzo')).toHaveCount(1);
  if (isPhone(page)) {
    await line(page, 'Fondo de marzo').scrollIntoViewIfNeeded();
    await expect(records.getByRole('button', { name: /^Filtrar/ })).toBeInViewport();
    await expect(records.getByRole('button', { name: 'Quitar el filtro Rosa Bitácora' })).toBeInViewport();
  }

  await filterTheLog(
    page,
    async (place) => {
      await place.getByLabel('Desde').fill('2026-03-01');
      await place.getByLabel('Hasta').fill('2026-03-31');
    },
    'Fechas',
  );
  await expect(lines).toHaveCount(1);
  await expect(note('1 de 1 registro')).toBeVisible();
  await expect(records.getByRole('button', { name: 'Quitar el filtro 1–31 mar 2026' })).toBeVisible();

  if (!isPhone(page)) await records.getByRole('button', { name: /^Fechas/ }).click();
  else await page.getByRole('button', { name: /^Filtrar($|,)/ }).click();
  await page.screenshot({ path: testInfo.outputPath('bitacora-fechas.png') });
  await page.getByLabel('Hasta').fill('2026-01-01');
  await expect(page.getByRole('alert').filter({ hasText: 'La fecha Desde va después de Hasta.' })).toBeVisible();
  await page.getByLabel('Desde').fill('2026-01-01');
  await expect(page.getByText('La fecha Desde va después de Hasta.')).toHaveCount(0);
  if (!isPhone(page)) await page.getByLabel('Hasta').press('Escape');
  else await page.getByRole('button', { name: 'Cerrar los filtros' }).click();

  await expect(records.getByText('Ningún registro coincide con los filtros.')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('bitacora-sin-resultados.png') });
  await records.getByRole('button', { name: 'Quitar filtros' }).last().click();
  await expect(page).toHaveURL(/\/bitacora$/);
  await expect(note('30 de 39 registros')).toBeVisible();
});
