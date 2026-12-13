import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { entryLine, openRecord, pickFund, save } from './ledger-page';
import { attemptTag } from './own-church';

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
  const tag = attemptTag(testInfo);
  const member = `Rincon${tag} Ortega`;
  await signIn(page);
  await addMember(page, member);

  await page.goto('/libro');
  let form = await openRecord(page, 'Ingreso');
  const fund = (name: string) => form.locator('label').filter({ hasText: new RegExp(`^${name}$`) });

  await fund('Diezmo').click();
  await form.getByLabel('Monto').pressSequentially('350000');
  await form.getByRole('radio', { name: /^Nequi del tesorero/ }).check({ force: true });
  await expect(form.getByLabel('Concepto')).toHaveValue('Diezmo');
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(form.getByText('Elija el miembro o marque Anónimo.')).toBeVisible();

  const search = form.getByLabel('Miembro que diezma');
  await search.pressSequentially(`rincon${tag.toLowerCase()} orte`);
  await form.getByRole('option', { name: member }).click();
  await expect(form.getByText(member)).toBeVisible();
  await expect(form.getByLabel('Monto')).toBeFocused();
  await form.getByLabel('Concepto').fill(`Diezmo de diciembre ${tag}`);
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(form.getByRole('status')).toHaveText(/Ingreso guardado/);
  await form.getByRole('button', { name: 'Cerrar sin guardar' }).click();
  await expect(form).toHaveCount(0);

  const tithe = entryLine(page, member);
  await expect(tithe).toContainText(`Diezmo de diciembre ${tag}`);
  await expect(tithe).toContainText('Nequi del tesorero');
  await expect(tithe).toContainText('$350.000');

  form = await openRecord(page, 'Ingreso');
  await fund('Ofrenda').click();
  await expect(form.getByLabel('Miembro que diezma')).toHaveCount(0);
  await expect(form.getByLabel('Concepto')).toHaveValue('Ofrenda');
  await form.getByLabel('Concepto').fill(`Ofrenda sobre ${tag}`);
  await form.getByLabel('Monto').pressSequentially('90000');
  await save(form, 'Ingreso');

  const offering = entryLine(page, `Ofrenda sobre ${tag}`);
  await expect(offering).toBeVisible();
  await expect(offering).toContainText('Efectivo');
  await expect(offering).not.toContainText(member);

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
  await pickFund(form, 'Diezmo');
  await form.getByLabel('Miembro que diezma').fill(`baja${tag.toLowerCase()}`);
  await expect(form.getByText(`«${member}» está desactivado. Se activa en Miembros.`)).toBeVisible();
  await expect(form.getByRole('link', { name: 'Miembros' })).toHaveAttribute('href', '/miembros');
  await expect(form.getByRole('option', { name: member })).toHaveCount(0);
});

for (const [colorScheme, muted] of [
  ['light', 'rgb(96, 91, 82)'],
  ['dark', 'rgb(168, 162, 150)'],
] as const) {
  test(`the help of the member search is readable (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await signIn(page);
    await page.goto('/libro');
    const form = await openRecord(page, 'Ingreso');
    await pickFund(form, 'Diezmo');

    const search = form.getByPlaceholder('Escriba el nombre o el apellido');
    await expect(search).toBeVisible();
    expect(await search.evaluate((input) => getComputedStyle(input, '::placeholder').color)).toBe(muted);
  });
}
