import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

async function addMember(page: Page, name: string, type: 'Persona' | 'Familia') {
  await page.getByLabel('Nombre del miembro nuevo').fill(name);
  await page.getByLabel('Tipo').first().selectOption({ label: type });
  await page.getByRole('button', { name: 'Crear miembro' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: name })).toBeVisible();
}

test('the treasurer creates, searches while typing, edits and deactivates a member', async ({ page }, testInfo) => {
  // Both projects (laptop and celular) share one database: one name each.
  const tag = testInfo.project.name.replace(/\W+/g, '');
  const family = `Zarate${tag} Lozano`;
  const person = `Quintero${tag} Ana`;
  await signIn(page);

  await page.getByRole('link', { name: 'Miembros' }).click();
  await expect(page.getByRole('heading', { name: 'Miembros' })).toBeVisible();

  await addMember(page, family, 'Familia');
  await addMember(page, person, 'Persona');
  await expect(page.getByRole('listitem').filter({ hasText: family }).getByText('Familia')).toBeVisible();

  // The list narrows with each letter, without accents or capitals mattering.
  const search = page.getByLabel('Buscar miembro');
  await search.pressSequentially(`zarat`);
  await expect(page.getByRole('listitem').filter({ hasText: family })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: person })).toHaveCount(0);
  await search.fill(`QUINTERO${tag}`.toLowerCase());
  await expect(page.getByRole('listitem').filter({ hasText: person })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: family })).toHaveCount(0);
  await search.fill('no existe ninguno asi');
  await expect(page.getByText('Ningún miembro coincide.')).toBeVisible();
  await search.fill('');

  // Edit name and type.
  const row = page.getByRole('listitem').filter({ hasText: person });
  await row.getByRole('button', { name: 'Editar' }).click();
  await row.getByLabel('Nombre', { exact: true }).fill(`${person} Mora`);
  await row.getByLabel('Tipo').selectOption({ label: 'Familia' });
  await row.getByRole('button', { name: 'Guardar' }).click();
  const edited = page.getByRole('listitem').filter({ hasText: `${person} Mora` });
  await expect(edited.getByText('Familia')).toBeVisible();

  // A repeated name says why.
  await page.getByLabel('Nombre del miembro nuevo').fill(family.toUpperCase());
  await page.getByRole('button', { name: 'Crear miembro' }).click();
  await expect(page.locator('form').getByRole('alert')).toHaveText(`Ya existe un miembro con el nombre «${family}».`);

  // Deactivate: it stays in the list, marked, and can be activated again; there is no delete.
  await edited.getByRole('button', { name: 'Desactivar' }).click();
  await expect(edited.getByText('Inactivo')).toBeVisible();
  await expect(edited.getByRole('button', { name: 'Borrar' })).toHaveCount(0);
  await page.getByLabel('Ocultar inactivos').check();
  await expect(page.getByRole('listitem').filter({ hasText: `${person} Mora` })).toHaveCount(0);
  await page.getByLabel('Ocultar inactivos').uncheck();
  await edited.getByRole('button', { name: 'Activar' }).click();
  await expect(edited.getByText('Inactivo')).toHaveCount(0);

  // Fits the screen: no sideways scroll on a phone or a laptop.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
