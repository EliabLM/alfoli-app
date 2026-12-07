import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

const bar = (page: Page) => page.getByRole('navigation', { name: 'Principal' });

test.describe('celular', () => {
  test.skip(({ isMobile }) => !isMobile, 'bottom bar: phone viewport only');

  test('the treasurer moves through the four tabs of the bottom bar and the active one is marked', async ({ page }) => {
    await signIn(page);
    const tabs = bar(page).getByRole('link');
    await expect(tabs).toHaveText(['Libro', 'Conciliar', 'Miembros', 'Más']);

    for (const [tab, heading] of [
      ['Libro', 'Libro'],
      ['Conciliar', 'Conciliación'],
      ['Miembros', 'Miembros'],
      ['Más', 'Más'],
    ]) {
      await bar(page).getByRole('link', { name: tab, exact: true }).click();
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
      await expect(bar(page).locator('[aria-current="page"]')).toHaveText(tab);
    }
  });

  test('the bar stays fixed at the bottom while the page scrolls and the page does not scroll sideways', async ({ page }) => {
    await signIn(page);
    await bar(page).getByRole('link', { name: 'Libro', exact: true }).click();
    await page.mouse.wheel(0, 2000);
    const box = await bar(page).boundingBox();
    const viewport = page.viewportSize()!;
    expect(box!.y + box!.height).toBeCloseTo(viewport.height, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });

  test('Más lists the sections that are not in the bar and each opens its screen', async ({ page }) => {
    await signIn(page);
    for (const section of ['Fondos', 'Ministerios', 'Rubros']) {
      await bar(page).getByRole('link', { name: 'Más', exact: true }).click();
      await page.getByRole('main').getByRole('link', { name: section, exact: true }).click();
      await expect(page.getByRole('heading', { name: section, exact: true })).toBeVisible();
      // Más stays marked while the user is inside one of its sections.
      await expect(bar(page).locator('[aria-current="page"]')).toHaveText('Más');
    }
    await bar(page).getByRole('link', { name: 'Más', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Salir' })).toBeVisible();
  });
});

test.describe('laptop', () => {
  test.skip(({ isMobile }) => isMobile, 'side menu: desktop viewport only');

  test('the side menu lists every section, marks the active one and there is no bottom bar', async ({ page }) => {
    await signIn(page);
    const menu = bar(page);
    await expect(menu).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Principal' })).toHaveCount(1);
    await expect(menu.getByRole('link')).toHaveText(['Libro', 'Conciliar', 'Miembros', 'Fondos', 'Ministerios', 'Rubros', 'Equipo', 'Bitácora']);

    await menu.getByRole('link', { name: 'Conciliar', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Conciliación', exact: true })).toBeVisible();
    await expect(menu.locator('[aria-current="page"]')).toHaveText('Conciliar');
    await expect(menu).toHaveCSS('position', 'static');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});
