import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';

/**
 * Menú lateral que se oculta (ALF-35, spec #78): only on a laptop. Visible
 * (248 px) the first time on a device, hidden (72 px) down to its icons, and
 * the device remembers how it was left.
 */

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

const sideMenu = (page: Page) => page.getByRole('complementary', { name: 'Menú' });

async function widthOf(page: Page) {
  return Math.round((await sideMenu(page).boundingBox())!.width);
}

test.describe('laptop', () => {
  test.skip(({ isMobile }) => isMobile, 'the menu that hides is only for a laptop');

  test('the menu is visible the first time, hides to its icons and stays as it was left after reloading', async ({ page }) => {
    await signIn(page);
    await expect(sideMenu(page)).toBeVisible();
    expect(await widthOf(page)).toBe(248);

    await sideMenu(page).getByRole('button', { name: 'Ocultar menú' }).click();
    await expect(sideMenu(page).getByRole('button', { name: 'Mostrar menú' })).toBeVisible();
    await expect.poll(() => widthOf(page)).toBe(72);
    await expect(page.getByRole('navigation', { name: 'Principal' }).getByRole('link')).toHaveCount(10);

    await page.reload();
    await expect(sideMenu(page).getByRole('button', { name: 'Mostrar menú' })).toBeVisible();
    expect(await widthOf(page)).toBe(72);

    await sideMenu(page).getByRole('button', { name: 'Mostrar menú' }).click();
    await expect.poll(() => widthOf(page)).toBe(248);
    await page.reload();
    await expect(sideMenu(page).getByRole('button', { name: 'Ocultar menú' })).toBeVisible();
    expect(await widthOf(page)).toBe(248);
  });
});

test.describe('laptop, menu hidden', () => {
  test.skip(({ isMobile }) => isMobile, 'the menu that hides is only for a laptop');

  test('each icon shows its name when the mouse rests on it', async ({ page }) => {
    await signIn(page);
    await sideMenu(page).getByRole('button', { name: 'Ocultar menú' }).click();
    const nav = page.getByRole('navigation', { name: 'Principal' });

    for (const section of ['Inicio', 'Libro', 'Conciliar', 'Miembros', 'Fondos', 'Cuentas', 'Ministerios', 'Rubros', 'Equipo', 'Bitácora']) {
      // Off the menu first, as a hand does between two icons, so the last name closes.
      await page.mouse.move(600, 400, { steps: 4 });
      await expect(page.getByRole('tooltip')).toHaveCount(0);
      await nav.getByRole('link', { name: section, exact: true }).hover();
      await expect(page.getByRole('tooltip')).toHaveText(section);
    }
  });
});

test.describe('laptop, foot of the menu', () => {
  test.skip(({ isMobile }) => isMobile, 'the menu that hides is only for a laptop');
  test.use({ colorScheme: 'light' });

  test('visible: the user with name, role and email, then Tema and Cerrar sesión in sight', async ({ page }) => {
    await signIn(page);
    const foot = sideMenu(page).getByRole('group', { name: 'Usuario' });
    await expect(foot.getByText(TEST_CHURCH.treasurer.name, { exact: true })).toBeVisible();
    await expect(foot.getByText('Tesorero', { exact: true })).toBeVisible();
    await expect(foot.getByText(TEST_CHURCH.treasurer.email, { exact: true })).toBeVisible();
    await expect(foot.getByRole('radiogroup', { name: 'Tema' })).toBeVisible();

    await foot.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('hidden: the theme icon moves on Claro → Oscuro → Sistema, and the sign out icon closes the session', async ({ page }) => {
    await signIn(page);
    await sideMenu(page).getByRole('button', { name: 'Ocultar menú' }).click();
    const foot = sideMenu(page).getByRole('group', { name: 'Usuario' });
    const html = page.locator('html');

    await foot.getByRole('button', { name: 'Tema: Sistema. Cambiar a Claro' }).click();
    await expect(html).not.toHaveClass(/\bdark\b/);
    await foot.getByRole('button', { name: 'Tema: Claro. Cambiar a Oscuro' }).click();
    await expect(html).toHaveClass(/\bdark\b/);
    await foot.getByRole('button', { name: 'Tema: Oscuro. Cambiar a Sistema' }).click();
    await expect(html).not.toHaveClass(/\bdark\b/);
    await expect(foot.getByRole('button', { name: 'Tema: Sistema. Cambiar a Claro' })).toBeVisible();

    await foot.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe('celular', () => {
  test.skip(({ isMobile }) => !isMobile, 'phone viewport only');

  test('the phone keeps its bottom bar and has no side menu to hide', async ({ page }) => {
    await signIn(page);
    await expect(page.getByRole('navigation', { name: 'Principal' })).toBeVisible();
    await expect(sideMenu(page)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Ocultar menú' })).toBeHidden();
  });
});
