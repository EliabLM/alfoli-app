import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';

async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

// One test: the acceptance is saved for good, so the steps depend on each other.
test('the treasurer accepts the privacy notice before using the app and downloads the template', async ({ page }) => {
  await signIn(page);

  // Blocked until accepting, from any page.
  await expect(page).toHaveURL(/\/privacidad$/);
  await expect(page.getByRole('heading', { name: 'Aviso de privacidad' })).toBeVisible();
  await expect(page.getByText('Texto provisional')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/privacidad$/);

  // The button stays off until the box is checked.
  const accept = page.getByRole('button', { name: 'Aceptar y continuar' });
  await expect(accept).toBeDisabled();
  await page.getByLabel(/la iglesia es la responsable/i).check();
  await accept.click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();

  // The template downloads from the app.
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Descargar plantilla de autorización' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('autorizacion-tratamiento-datos.txt');
  const { readFile } = await import('node:fs/promises');
  const content = await readFile((await download.path())!, 'utf8');
  expect(content).toContain(TEST_CHURCH.name);

  // Accepted for good: signing in again goes straight to the app.
  await page.getByRole('button', { name: 'Salir' }).click();
  await signIn(page);
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
  await expectNoSidewaysScroll(page);
});
