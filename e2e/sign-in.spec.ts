import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { signOut } from './navigation';

async function signIn(page: Page, password: string) {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

test('the treasurer signs in and sees the name of their church', async ({ page }) => {
  await signIn(page, TEST_CHURCH.treasurer.password);

  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
  await expect(page.getByRole('main').getByText('Tesorero')).toBeVisible();
  // Fits the screen: no sideways scroll on a phone or a laptop.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('a wrong password does not get in', async ({ page }) => {
  await signIn(page, 'otra-clave-123');

  await expect(page.locator('form').getByRole('alert')).toHaveText('Correo o clave incorrectos.');
  await expect(page).toHaveURL(/\/login$/);
});

test('the treasurer signs out', async ({ page }) => {
  await signIn(page, TEST_CHURCH.treasurer.password);
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();

  await signOut(page);

  await expect(page).toHaveURL(/\/login$/);
});

test('after signing out the session is closed, even when the server takes a while', async ({ page }) => {
  await signIn(page, TEST_CHURCH.treasurer.password);
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
  // A slow server, as in a busy CI runner.
  await page.route('**/api/auth/sign-out', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    await route.continue();
  });

  await signOut(page);
  // What a spec does next: it must not cut the sign out short.
  await page.goto('/');

  await expect(page).toHaveURL(/\/login$/);
});
