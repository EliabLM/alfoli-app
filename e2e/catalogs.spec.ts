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

const catalogs = [
  { noun: 'ministerio', link: 'Ministerios', heading: 'Ministerios', protectedName: 'Administración' },
  { noun: 'rubro', link: 'Rubros', heading: 'Rubros', protectedName: null },
];

for (const { noun, link, heading, protectedName } of catalogs) {
  test(`the treasurer creates, renames, deactivates and deletes a ${noun}`, async ({ page }, testInfo) => {
    // Both projects (laptop and celular) share one database: one name each.
    const name = `Prueba ${noun} ${testInfo.project.name}`;
    await signIn(page);

    await goTo(page, link);
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    if (protectedName) {
      const protectedItem = page.getByRole('listitem').filter({ hasText: protectedName });
      await expect(protectedItem).toBeVisible();
      await expect(protectedItem.getByRole('button', { name: 'Desactivar' })).toHaveCount(0);
      await expect(protectedItem.getByRole('button', { name: 'Borrar' })).toHaveCount(0);
    }

    await page.getByLabel(`Nombre del ${noun} nuevo`).fill(name);
    await page.getByRole('button', { name: `Crear ${noun}` }).click();
    const item = page.getByRole('listitem').filter({ hasText: name });
    await expect(item).toBeVisible();

    await item.getByRole('button', { name: 'Renombrar' }).click();
    await item.getByLabel('Nuevo nombre').fill(`${name} nuevo`);
    await item.getByRole('button', { name: 'Guardar' }).click();
    const renamed = page.getByRole('listitem').filter({ hasText: `${name} nuevo` });
    await expect(renamed).toBeVisible();

    await renamed.getByRole('button', { name: 'Desactivar' }).click();
    await expect(renamed.getByText('Inactivo')).toBeVisible();
    await expect(renamed.getByRole('button', { name: 'Activar' })).toBeVisible();

    // Fits the screen: no sideways scroll on a phone or a laptop.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    page.once('dialog', (dialog) => dialog.accept());
    await renamed.getByRole('button', { name: 'Borrar' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: `${name} nuevo` })).toHaveCount(0);
  });

  test(`a repeated ${noun} name shows why it was not created`, async ({ page }) => {
    await signIn(page);
    await page.goto(`/${link.toLowerCase()}`);

    // The first one of each catalog exists: a ministry from onboarding, a line item made here.
    const name = protectedName ?? 'Aseo';
    if (!protectedName) {
      await page.getByLabel(`Nombre del ${noun} nuevo`).fill(name);
      await page.getByRole('button', { name: `Crear ${noun}` }).click();
      await expect(page.getByRole('listitem').filter({ hasText: name }).first()).toBeVisible();
    }
    await page.getByLabel(`Nombre del ${noun} nuevo`).fill(name.toUpperCase());
    await page.getByRole('button', { name: `Crear ${noun}` }).click();

    await expect(page.locator('form').getByRole('alert')).toHaveText(
      `Ya existe un ${noun} con el nombre «${name}».`,
    );
  });
}
