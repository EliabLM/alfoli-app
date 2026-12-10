import { expect, test } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';

/** Tab titles and the login's help texts (ALF-34, spec #78). */

const HOME_TITLE = 'Alfolí App - Contabilidad para su iglesia';

test('entrar: título de la pestaña y textos de ayuda en los campos', async ({ page }) => {
  await page.goto('/login');

  await expect(page).toHaveTitle(HOME_TITLE);
  await expect(page.getByLabel('Correo')).toHaveAttribute('placeholder', 'correo@ejemplo.com');
  await expect(page.getByLabel('Clave')).toHaveAttribute('placeholder', '********');
});

test('cada pantalla dice su nombre en la pestaña', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
  await expect(page).toHaveTitle(HOME_TITLE);

  for (const [path, name] of [
    ['/libro', 'Libro'],
    ['/conciliacion', 'Conciliación'],
    ['/miembros', 'Miembros'],
    ['/fondos', 'Fondos'],
    ['/cuentas', 'Cuentas'],
    ['/ministerios', 'Ministerios'],
    ['/rubros', 'Rubros'],
    ['/equipo', 'Equipo'],
    ['/bitacora', 'Bitácora'],
    ['/mas', 'Más'],
    ['/perfil', 'Perfil'],
    ['/invitacion/enlace-inventado', 'Invitación'],
  ] as const) {
    await page.goto(path);
    await expect(page).toHaveTitle(`${name} | Alfolí App`);
  }
});
