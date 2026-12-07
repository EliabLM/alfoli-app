import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { goTo } from './navigation';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

test('the treasurer creates, renames, restricts and deactivates a fund', async ({ page }, testInfo) => {
  // Both projects (laptop and celular) share one database: one name each.
  const name = `Protemplo ${testInfo.project.name}`;
  await signIn(page);

  await goTo(page, 'Fondos');
  await expect(page.getByRole('heading', { name: 'Fondos' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Diezmo de diezmos' })).toBeVisible();

  await page.getByLabel('Nombre del fondo nuevo').fill(name);
  await page.getByRole('button', { name: 'Crear fondo' }).click();
  const fund = page.getByRole('listitem').filter({ hasText: name });
  await expect(fund).toBeVisible();

  await fund.getByRole('button', { name: 'Renombrar' }).click();
  await fund.getByLabel('Nuevo nombre').fill(`${name} nuevo`);
  await fund.getByRole('button', { name: 'Guardar' }).click();
  const renamed = page.getByRole('listitem').filter({ hasText: `${name} nuevo` });
  await expect(renamed).toBeVisible();

  await renamed.getByRole('button', { name: 'Marcar restringido' }).click();
  await expect(renamed.getByText('Restringido')).toBeVisible();

  await renamed.getByRole('button', { name: 'Desactivar' }).click();
  await expect(renamed.getByText('Inactivo')).toBeVisible();
  await expect(renamed.getByRole('button', { name: 'Activar' })).toBeVisible();

  // Fits the screen: no sideways scroll on a phone or a laptop.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('a repeated fund name shows why it was not created', async ({ page }) => {
  await signIn(page);
  await page.goto('/fondos');

  await page.getByLabel('Nombre del fondo nuevo').fill('diezmo de diezmos');
  await page.getByRole('button', { name: 'Crear fondo' }).click();

  await expect(page.locator('form').getByRole('alert')).toHaveText('Ya existe un fondo con el nombre «Diezmo de diezmos».');
});
