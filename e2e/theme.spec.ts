import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { signOut } from './navigation';
import { isPhone } from './ledger-page';

/**
 * Tema oscuro (ALF-33, spec #78): Sistema by default, the choice is kept on
 * this device (not in the account) and the page never shows the wrong theme
 * first, the login included.
 */

declare global {
  interface Window {
    /** Classes of <html> at the moment the page's first <main> reaches the DOM. */
    __classesWhenContentArrived?: string;
  }
}

/**
 * Records the classes of <html> when the first content reaches the DOM, long
 * before React hydrates. If the theme were set by React, the dark class would
 * still be missing at that moment: that is the flash of the wrong theme.
 */
async function watchFirstContent(page: Page) {
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector('main')) return;
      window.__classesWhenContentArrived = document.documentElement.className;
      observer.disconnect();
    });
    observer.observe(document, { childList: true, subtree: true });
  });
}

async function themeWhenContentArrived(page: Page) {
  await page.waitForFunction(() => window.__classesWhenContentArrived !== undefined);
  const classes = await page.evaluate(() => window.__classesWhenContentArrived!.split(/\s+/));
  return classes.includes('dark') ? 'dark' : 'light';
}

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

/** The selector is in the side menu on a laptop and in Más on a phone. */
async function themeSelector(page: Page) {
  const selector = page.getByRole('radiogroup', { name: 'Tema' });
  // Only a phone has to go to Más; `isVisible` does not wait, so a laptop never asks it.
  if (isPhone(page) && !(await selector.isVisible())) {
    await page.getByRole('link', { name: 'Más', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Más' })).toBeVisible();
  }
  await expect(selector).toBeVisible();
  return selector;
}

async function choose(page: Page, theme: 'Claro' | 'Oscuro' | 'Sistema') {
  const selector = await themeSelector(page);
  await selector.getByText(theme, { exact: true }).click();
  await expect(selector.getByRole('radio', { name: theme })).toBeChecked();
}

const html = (page: Page) => page.locator('html');

test.describe('device in dark mode', () => {
  test.use({ colorScheme: 'dark' });

  test('with no choice the login and the app follow the system, with no flash of the light theme', async ({ page }) => {
    await watchFirstContent(page);
    await page.goto('/login');
    expect(await themeWhenContentArrived(page)).toBe('dark');
    await expect(html(page)).toHaveClass(/\bdark\b/);

    await signIn(page);
    await expect(html(page)).toHaveClass(/\bdark\b/);
    const selector = await themeSelector(page);
    await expect(selector.getByRole('radio', { name: 'Sistema' })).toBeChecked();
  });

  test('choosing Claro lightens the whole app, and it stays after reloading and after signing out', async ({ page }) => {
    await signIn(page);
    await choose(page, 'Claro');
    await expect(html(page)).not.toHaveClass(/\bdark\b/);
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(250, 250, 247)');

    await watchFirstContent(page);
    await page.reload();
    expect(await themeWhenContentArrived(page)).toBe('light');
    await expect(html(page)).not.toHaveClass(/\bdark\b/);
    await expect((await themeSelector(page)).getByRole('radio', { name: 'Claro' })).toBeChecked();

    await signOut(page);
    await expect(html(page)).not.toHaveClass(/\bdark\b/);
  });
});

test.describe('device in light mode', () => {
  test.use({ colorScheme: 'light' });

  test('choosing Oscuro darkens the whole app, and the login keeps it after signing out', async ({ page }) => {
    await signIn(page);
    await expect(html(page)).not.toHaveClass(/\bdark\b/);
    await choose(page, 'Oscuro');
    await expect(html(page)).toHaveClass(/\bdark\b/);
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(20, 19, 17)');

    await signOut(page);
    await watchFirstContent(page);
    await page.reload();
    expect(await themeWhenContentArrived(page)).toBe('dark');
    await expect(html(page)).toHaveClass(/\bdark\b/);
    await expect(page.getByRole('radiogroup', { name: 'Tema' })).toHaveCount(0);
  });
});
