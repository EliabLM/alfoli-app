import { expect, type Page } from '@playwright/test';
import { isPhone } from './ledger-page';

export async function showPart(page: Page, tab: 'Efectivo contado' | 'Plata real' | 'Resumen' | 'Saldos iniciales') {
  if (isPhone(page)) await page.getByRole('tab', { name: tab, exact: true }).click();
}

export async function addMember(page: Page, name: string) {
  await page.goto('/miembros');
  await page.getByRole('button', { name: /^Agregar (el primer )?miembro$/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Agregar miembro' });
  await dialog.getByLabel('Nombre como va en el libro').fill(name);
  await dialog.getByRole('button', { name: 'Agregar miembro' }).click();
  await expect(page.getByRole('status')).toHaveText(/Miembro agregado/);
}
