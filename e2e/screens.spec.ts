import { expect, test } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { expectNoSidewaysScroll } from './layout';

test('entrar: se ve bien y habla de usted', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByText('Contabilidad para su iglesia')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill('clave-equivocada-1');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.locator('form').getByRole('alert')).toHaveText('El correo o la clave no coinciden. Revíselos e intente de nuevo.');
  await expectNoSidewaysScroll(page);
});

test('fondos, ministerios, rubros y libro caben en la pantalla', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();

  for (const [path, heading] of [
    ['/fondos', 'Fondos'],
    ['/cuentas', 'Cuentas'],
    ['/ministerios', 'Ministerios'],
    ['/rubros', 'Rubros'],
    ['/libro', 'Libro'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading, exact: true }).first()).toBeVisible();
    await expectNoSidewaysScroll(page);
  }
});
