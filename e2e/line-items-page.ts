import { expect, type Page } from '@playwright/test';

/** Creates a line item from the catalog, which must be open: a payment of Administración, as the form comes. */
export async function createPayment(page: Page, name: string) {
  await page.getByRole('button', { name: 'Crear rubro' }).click();
  const form = page.getByRole('form', { name: 'Rubro nuevo' });
  await form.getByLabel('Nombre').fill(name);
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: name })).toBeVisible();
}
