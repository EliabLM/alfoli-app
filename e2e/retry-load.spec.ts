import { expect, test } from '@playwright/test';
import pg from 'pg';
import { registerChurch, signInAndAccept } from './own-church';

async function asOwner(sql: string) {
  const owner = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await owner.connect();
  try {
    await owner.query(sql);
  } finally {
    await owner.end();
  }
}

async function breakTable(table: string) {
  await asOwner(`ALTER TABLE "${table}" RENAME TO "${table}_unavailable"`);
  return () => asOwner(`ALTER TABLE "${table}_unavailable" RENAME TO "${table}"`);
}

test('«Intentar de nuevo» vuelve a pedir los datos en cada pantalla que no cargó', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Reintento', 'Rosa Reintento', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  const main = page.getByRole('main');
  const screens = [
    { path: '/', table: 'entries', failed: 'No pudimos cargar el inicio', loaded: main.getByRole('heading', { name: church.name }) },
    { path: '/libro', table: 'entries', failed: 'No pudimos cargar el libro', loaded: main.getByRole('button', { name: /^Registrar/ }).filter({ visible: true }).first() },
    { path: '/cuentas', table: 'money_accounts', failed: 'No pudimos cargar las cuentas', loaded: main.getByRole('listitem', { name: 'Nequi del tesorero', exact: true }) },
    { path: '/fondos', table: 'funds', failed: 'No pudimos cargar los fondos', loaded: main.getByRole('button', { name: /fondo/i }).filter({ visible: true }).first() },
    { path: '/miembros', table: 'members', failed: 'No pudimos cargar los miembros', loaded: main.getByRole('heading', { name: 'Agregue a quienes diezman' }) },
    { path: '/bitacora', table: 'audit_logs', failed: 'No pudimos cargar la bitácora', loaded: main.getByText('Aceptó el aviso de privacidad').filter({ visible: true }) },
  ];

  for (const { path, table, failed, loaded } of screens) {
    await test.step(path, async () => {
      const error = main.getByText(failed);
      const restore = await breakTable(table);
      try {
        await page.goto(path);
        await expect(error).toBeVisible();
      } finally {
        await restore();
      }
      await main.getByRole('button', { name: 'Intentar de nuevo' }).click();
      await expect.soft(loaded, path).toBeVisible();
      await expect.soft(error, path).toHaveCount(0);
    });
  }
});
