import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { expectNoSidewaysScroll } from './layout';

const NOWHERE = '/esta-pagina-no-existe';
const NO_SUCH_ID = '00000000-0000-4000-8000-000000000000';

/** The page of an address that leads nowhere (issue #74): in Spanish, with the way back to the book. */
async function expectNotFoundPage(page: Page) {
  await expect(page.getByRole('heading', { name: 'No encontramos esta página' })).toBeVisible();
  await expect(page.getByText('Revise que la dirección esté bien escrita.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Volver al Libro' })).toBeVisible();
  await expect(page.getByText('This page could not be found')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
}

test('una dirección que no existe, sin sesión', async ({ page }) => {
  const response = await page.goto(NOWHERE);
  expect(response!.status()).toBe(404);
  await expectNotFoundPage(page);
  await expect(page).toHaveTitle('Página no encontrada | Alfolí App');

  // The book asks to sign in first.
  await page.getByRole('link', { name: 'Volver al Libro' }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('una dirección que no existe, con sesión', async ({ page }, testInfo) => {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();

  // No such route, and routes that exist but with nothing behind the id.
  for (const path of [NOWHERE, '/libro/no/existe', `/conciliacion/${NO_SUCH_ID}`, '/conciliacion/abc', `/bitacora/${NO_SUCH_ID}`]) {
    await page.goto(path);
    await expectNotFoundPage(page);
  }
  await page.screenshot({ path: testInfo.outputPath('no-encontrada.png'), fullPage: true });

  await page.getByRole('link', { name: 'Volver al Libro' }).click();
  await expect(page).toHaveURL(/\/libro$/);
  await expect(page.getByRole('heading', { name: 'Libro', exact: true }).first()).toBeVisible();
});
