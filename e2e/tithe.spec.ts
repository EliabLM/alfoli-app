import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { entryLine, openRecord, pickFund, save } from './ledger-page';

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
  let form = await openRecord(page, 'Ingreso');
  // The chip is the label of a visually hidden radio: click what the person sees.
  const fund = (name: string) => form.locator('label').filter({ hasText: new RegExp(`^${name}$`) });

  // A tithe asks for its member, and says what to do if nobody knows who gave it.
  await fund('Diezmos').click();
  await form.getByLabel('Monto').pressSequentially('350000');
  await form.getByLabel('Transferencia').check({ force: true });
  // The concept fills itself in, and can be changed.
  await expect(form.getByLabel('Concepto')).toHaveValue('Diezmo');
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(form.getByText('El diezmo lleva el miembro que lo dio. Si no se sabe quién fue, regístrelo en Ofrendas.')).toBeVisible();

  // The member is searched while typing, by any part of the name.
  const search = form.getByLabel('Miembro que diezma');
  await search.pressSequentially(`rincon${tag.toLowerCase()} orte`);
  await form.getByRole('option', { name: member }).click();
  await expect(form.getByText(member)).toBeVisible();
  await expect(form.getByLabel('Monto')).toBeFocused();
  await form.getByLabel('Concepto').fill(`Diezmo de diciembre ${tag}`);
  // After a tithe the panel stays open for the next one: the treasurer closes it.
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(form.getByRole('status')).toHaveText(/Ingreso guardado/);
  await form.getByRole('button', { name: 'Cerrar sin guardar' }).click();
  await expect(form).toHaveCount(0);

  const tithe = entryLine(page, member);
  await expect(tithe).toContainText(`Diezmo de diciembre ${tag}`);
  await expect(tithe).toContainText('Diezmos');
  await expect(tithe).toContainText('Transferencia');
  await expect(tithe).toContainText('$350.000');

  // An offering carries nobody, even if it came in an envelope: no member field.
  form = await openRecord(page, 'Ingreso');
  await fund('Ofrendas').click();
  await expect(form.getByLabel('Miembro que diezma')).toHaveCount(0);
  await expect(form.getByLabel('Concepto')).toHaveValue('Ofrenda');
  await form.getByLabel('Concepto').fill(`Ofrenda sobre ${tag}`);
  await form.getByLabel('Monto').pressSequentially('90000');
  await save(form, 'Ingreso');

  const offering = entryLine(page, `Ofrenda sobre ${tag}`);
  await expect(offering).toBeVisible();
  await expect(offering).toContainText('Efectivo');
  await expect(offering).not.toContainText(member);

  // Fits the screen: no sideways scroll on a phone or a laptop.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('the member field of a tithe does not offer a deactivated member and says where to activate it', async ({ page }, testInfo) => {
  const tag = testInfo.project.name.replace(/\W+/g, '');
  const member = `Baja${tag} Mora`;
  await signIn(page);
  await addMember(page, member);
  await page.getByRole('listitem').or(page.getByRole('row')).filter({ hasText: member }).getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('button', { name: 'Desactivar miembro' }).click();
  await page.getByRole('alertdialog', { name: 'Desactivar miembro' }).getByRole('button', { name: 'Desactivar' }).click();
  await expect(page.getByRole('status')).toHaveText(/Miembro desactivado/);

  await page.goto('/libro');
  const form = await openRecord(page, 'Ingreso');
  await pickFund(form, 'Diezmos');
  await form.getByLabel('Miembro que diezma').fill(`baja${tag.toLowerCase()}`);
  await expect(form.getByText(`«${member}» está desactivado. Se activa en Miembros.`)).toBeVisible();
  await expect(form.getByRole('link', { name: 'Miembros' })).toHaveAttribute('href', '/miembros');
  await expect(form.getByRole('option', { name: member })).toHaveCount(0);
});

// --muted-foreground of each theme, whose AA contrast guards theme-tokens.test.ts.
for (const [colorScheme, muted] of [
  ['light', 'rgb(96, 91, 82)'],
  ['dark', 'rgb(168, 162, 150)'],
] as const) {
  test(`the help of the member search is readable (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await signIn(page);
    await page.goto('/libro');
    const form = await openRecord(page, 'Ingreso');
    await pickFund(form, 'Diezmos');

    const search = form.getByPlaceholder('Escriba el nombre o el apellido');
    await expect(search).toBeVisible();
    expect(await search.evaluate((input) => getComputedStyle(input, '::placeholder').color)).toBe(muted);
  });
}
