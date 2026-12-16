import { expect, type Page } from '@playwright/test';

export async function openWithProposal(page: Page) {
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const field = page.getByRole('dialog', { name: 'Abrir conciliación' }).getByLabel('Título');
  await expect(field).toBeFocused();
  await field.press('Enter');
}
