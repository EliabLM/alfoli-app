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
  await expect(page.getByRole('main').getByText(`${TEST_CHURCH.treasurer.name} · Tesorero`)).toBeVisible();
  // Fits the screen: no sideways scroll on a phone or a laptop.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

// The red of --destructive in each theme (Design «Login en los dos temas»).
for (const [colorScheme, destructive] of [
  ['light', 'rgb(180, 35, 24)'],
  ['dark', 'rgb(242, 135, 124)'],
] as const) {
  test(`a wrong password does not get in and marks the fields (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await signIn(page, 'otra-clave-123');

    await expect(page.locator('form').getByRole('alert')).toHaveText('El correo o la clave no coinciden. Revíselos e intente de nuevo.');
    await expect(page.getByLabel('Correo')).toHaveCSS('border-top-color', destructive);
    await expect(page.getByLabel('Clave')).toHaveCSS('border-top-color', destructive);
    await expect(page).toHaveURL(/\/login$/);
  });
}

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
