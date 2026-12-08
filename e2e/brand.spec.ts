import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';

/** The «A» as icon of the tab and of the phone, and as logo (ALF-34, spec #78). */

/** The mark is green with a white «A» in both themes: it is the brand, not a themed button. */
async function expectMark(page: Page, mark: ReturnType<Page['locator']>, size: number) {
  await expect(mark).toBeVisible();
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(mark).toHaveCSS('background-color', 'rgb(31, 92, 69)');
    await expect(mark).toHaveCSS('color', 'rgb(255, 255, 255)');
  }
  await expect(mark).toHaveCSS('width', `${size}px`);
}

test('la pestaña y la pantalla de inicio del celular usan la A', async ({ page, request }) => {
  await page.goto('/login');

  for (const selector of [
    'link[rel="icon"][href^="/favicon.ico"]',
    'link[rel="icon"][type="image/svg+xml"]',
    'link[rel="apple-touch-icon"][sizes="180x180"]',
    'link[rel="manifest"]',
  ]) {
    const href = await page.locator(selector).getAttribute('href');
    expect((await request.get(href!)).ok(), selector).toBe(true);
  }
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', 'Alfolí');

  const manifest = await (await request.get('/manifest.webmanifest')).json();
  const maskable = manifest.icons.find((icon: { purpose: string }) => icon.purpose === 'maskable');
  expect(maskable.sizes).toBe('512x512');
  expect((await request.get(maskable.src)).headers()['content-type']).toBe('image/png');
});

test('la A reemplaza la casita en el login y está en el menú', async ({ page }, testInfo) => {
  await page.goto('/login');
  await expectMark(page, page.getByRole('main').locator('[data-slot="brand-mark"]'), 44);
  await expect(page.locator('.lucide-landmark')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('login-oscuro.png') });

  await page.goto('/invitacion/enlace-inventado');
  await expectMark(page, page.getByRole('main').locator('[data-slot="brand-mark"]'), 44);
  await expect(page.locator('.lucide-landmark')).toHaveCount(0);

  // The side menu is only for the computer; the phone keeps its bottom bar.
  if (testInfo.project.name !== 'laptop') return;
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
  const home = page.getByRole('complementary').getByRole('link', { name: `Alfolí ${TEST_CHURCH.name}` });
  await expectMark(page, home.locator('[data-slot="brand-mark"]'), 36);
  await page.screenshot({ path: testInfo.outputPath('menu-oscuro.png') });
});
