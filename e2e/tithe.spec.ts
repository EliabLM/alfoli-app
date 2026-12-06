import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

async function addMember(page: Page, name: string) {
  await page.goto('/miembros');
  await page.getByRole('button', { name: /^Agregar (el primer )?miembro$/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Agregar miembro' });
  await dialog.getByLabel('Nombre como va en el libro').fill(name);
  await dialog.getByRole('radio', { name: 'Familia' }).check({ force: true });
  await dialog.getByRole('button', { name: 'Agregar miembro' }).click();
  await expect(page.getByRole('status')).toHaveText(/Miembro agregado/);
}

test('diezmo con miembro: the treasurer records a tithe under the member who gave it and an offering with nobody', async ({
  page,
}, testInfo) => {
  // Both projects (laptop and celular) share one database: one name each.
  const tag = testInfo.project.name.replace(/\W+/g, '');
  const member = `Rincon${tag} Ortega`;
  await signIn(page);
  await addMember(page, member);

  await page.goto('/libro');
  const form = page.getByRole('form', { name: 'Registrar un ingreso' });
  // The chip is the label of a visually hidden radio: click what the person sees.
  const fund = (name: string) => form.locator('label').filter({ hasText: new RegExp(`^${name}$`) });

  // A tithe asks for its member, and says what to do if nobody knows who gave it.
  await fund('Diezmos').click();
  await form.getByLabel('Monto').pressSequentially('350000');
  await form.getByLabel('Transferencia').check({ force: true });
  await form.getByRole('button', { name: 'Registrar ingreso' }).click();
  await expect(form.getByRole('alert')).toContainText('El diezmo lleva el miembro que lo dio');

  // The member is searched while typing, by any part of the name.
  const search = form.getByLabel('Miembro que diezma');
  await search.pressSequentially(`rincon${tag.toLowerCase()} orte`);
  await form.getByRole('button', { name: member }).click();
  await expect(form.getByText(member)).toBeVisible();
  await form.getByRole('button', { name: 'Registrar ingreso' }).click();

  const tithe = page.getByRole('row').filter({ hasText: member });
  await expect(tithe).toContainText('Diezmo');
  await expect(tithe).toContainText('Diezmos');
  await expect(tithe).toContainText('Transferencia');
  await expect(tithe.getByRole('cell').nth(2)).toHaveText('$ 350.000');

  // An offering carries nobody, even if it came in an envelope: no member field.
  await fund('Ofrendas').click();
  await expect(form.getByLabel('Miembro que diezma')).toHaveCount(0);
  await form.getByLabel('Concepto').fill(`Ofrenda sobre ${tag}`);
  await form.getByLabel('Monto').pressSequentially('90000');
  await form.getByLabel('Efectivo').check({ force: true });
  await form.getByRole('button', { name: 'Registrar ingreso' }).click();

  const offering = page.getByRole('row').filter({ hasText: `Ofrenda sobre ${tag}` });
  await expect(offering).toBeVisible();
  await expect(offering).not.toContainText(member);

  // Fits the screen: no sideways scroll on a phone or a laptop.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('the member field of a tithe does not offer a deactivated member', async ({ page }, testInfo) => {
  const tag = testInfo.project.name.replace(/\W+/g, '');
  const member = `Baja${tag} Mora`;
  await signIn(page);
  await addMember(page, member);
  await page.getByRole('listitem').filter({ hasText: member }).getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('button', { name: 'Desactivar miembro' }).click();
  await page.getByRole('alertdialog', { name: 'Desactivar miembro' }).getByRole('button', { name: 'Desactivar' }).click();
  await expect(page.getByRole('status')).toHaveText(/Miembro desactivado/);

  await page.goto('/libro');
  const form = page.getByRole('form', { name: 'Registrar un ingreso' });
  await form.getByRole('radio', { name: 'Diezmos', exact: true }).check({ force: true });
  await form.getByLabel('Miembro que diezma').fill(`baja${tag.toLowerCase()}`);
  await expect(form.getByText('No hay un miembro con ese nombre')).toBeVisible();
  await expect(form.getByRole('button', { name: member })).toHaveCount(0);
});
