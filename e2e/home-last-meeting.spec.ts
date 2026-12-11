import { expect, test } from '@playwright/test';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

/** Issue 184: the block Última reunión of the home page (Inicio). */
test('última reunión: not there until the first meeting closes, and it opens its minutes', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Reunion', 'Rosa Reunion', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);

  const block = page.getByRole('link', { name: 'Última reunión' });
  await expect(page.getByText('Registre los diezmos de la quincena y haga el primer conteo.')).toBeVisible();
  await expect(block).toHaveCount(0);

  await page.getByRole('link', { name: 'Registrar diezmo' }).click();
  const form = page.getByRole('dialog', { name: /^Registrar (movimiento|ingreso)$/ });
  await form.getByRole('checkbox', { name: 'Anónimo' }).check({ force: true });
  await form.getByLabel('Monto').fill('85000');
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Ingreso guardado.' })).toBeVisible();

  await page.goto('/conciliacion');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(open).toHaveCount(0);

  await goTo(page, 'Inicio');
  await expect(block).toContainText(/Quincena del \d+ de [a-z]+ · Reunión del /);
  await expect(block.getByRole('definition')).toHaveCount(7);
  await expect(block).toContainText('Cuadró');
  await expectNoSidewaysScroll(page);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: testInfo.outputPath(`inicio-ultima-reunion-${colorScheme}.png`), fullPage: true });
  }

  await block.click();
  await expect(page).toHaveURL(/\/conciliacion\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('region', { name: 'Resumen de la quincena' })).toBeVisible();
});
