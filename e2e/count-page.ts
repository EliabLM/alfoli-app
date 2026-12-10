import { expect, type Locator, type Page } from '@playwright/test';
import { isPhone } from './ledger-page';

/** On a phone the count shows one part at a time (spec 128, the tabs of the Design). */
export async function showPart(page: Page, tab: 'Sobres' | 'Ofrendas' | 'Transferencias' | 'Plata real' | 'Efectivo contado' | 'Resumen' | 'Saldos iniciales') {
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

export async function countEnvelope(envelopes: Locator, member: string, amount: string) {
  await showPart(envelopes.page(), 'Sobres');
  await envelopes.getByLabel('Miembro que diezma').fill(member.slice(0, 5));
  await envelopes.getByRole('option', { name: new RegExp(member) }).click();
  // With touches too, the next step is the amount.
  await expect(envelopes.getByLabel('Monto')).toBeFocused();
  await envelopes.getByLabel('Monto').pressSequentially(amount);
  await envelopes.getByRole('button', { name: 'Guardar sobre' }).click();
  await expect(envelopes.getByRole('listitem').filter({ hasText: member })).toBeVisible();
  // Ready for the next envelope.
  await expect(envelopes.getByLabel('Monto')).toHaveValue('');
  await expect(envelopes.getByLabel('Miembro que diezma')).toHaveValue('');
}

/** One cash offering of the count; without a concept it is "Ofrenda suelta". */
export async function countOffering(offerings: Locator, amount: string, concept = '') {
  await showPart(offerings.page(), 'Ofrendas');
  await offerings.getByLabel('Monto').pressSequentially(amount);
  if (concept) await offerings.getByLabel('Concepto (opcional)').fill(concept);
  await offerings.getByRole('button', { name: 'Guardar ofrenda' }).click();
  // Ready for the next one.
  await expect(offerings.getByLabel('Monto')).toHaveValue('');
  await expect(offerings.getByLabel('Concepto (opcional)')).toHaveValue('');
}
