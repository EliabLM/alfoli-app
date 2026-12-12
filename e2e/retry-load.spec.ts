import { expect, test, type Page } from '@playwright/test';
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

async function holdReloads(page: Page) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    (url) => url.searchParams.has('_rsc'),
    async (route) => {
      if (!route.request().headers()['next-router-prefetch']) await released;
      await route.continue();
    },
  );
  return release;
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
      const release = await holdReloads(page);
      await main.getByRole('button', { name: 'Intentar de nuevo' }).click();
      await expect.soft(main.getByRole('button', { name: 'Reintentando…' }), path).toBeDisabled();
      release();
      await expect.soft(loaded, path).toBeVisible();
      await expect.soft(error, path).toHaveCount(0);
      await page.unrouteAll({ behavior: 'wait' });
    });
  }
});

test('sin conexión, «Intentar de nuevo» deja la pantalla de error de la app', async ({ page, context }, testInfo) => {
  test.slow();
  const church = registerChurch('ReintentoSinRed', 'Rosa Sin Red', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  const main = page.getByRole('main');
  const error = main.getByText('No pudimos cargar los miembros');
  const retry = main.getByRole('button', { name: 'Intentar de nuevo' });
  const restore = await breakTable('members');
  try {
    await page.goto('/miembros');
    await expect(error).toBeVisible();
  } finally {
    await restore();
  }

  await context.setOffline(true);
  await retry.click();
  await page.waitForTimeout(2000);
  await expect(page).toHaveURL(/\/miembros$/);
  await expect(error).toBeVisible();

  await context.setOffline(false);
  await retry.click();
  await expect(main.getByRole('heading', { name: 'Agregue a quienes diezman' })).toBeVisible();
});
