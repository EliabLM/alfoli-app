import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { createPayment } from './line-items-page';
import { goTo } from './navigation';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

test('the treasurer creates, renames, deactivates and deletes a ministry', async ({ page }, testInfo) => {
  // Both projects (laptop and celular) share one database: one name each.
  const name = `Prueba ministerio ${testInfo.project.name}`;
  await signIn(page);

  await goTo(page, 'Ministerios');
  await expect(page.getByRole('heading', { name: 'Ministerios' })).toBeVisible();
  const administration = page.getByRole('listitem').filter({ hasText: 'Administración' });
  await expect(administration).toBeVisible();
  await expect(administration.getByRole('button', { name: 'Desactivar' })).toHaveCount(0);
  await expect(administration.getByRole('button', { name: 'Borrar' })).toHaveCount(0);

  await page.getByLabel('Nombre del ministerio nuevo').fill(name);
  await page.getByRole('button', { name: 'Crear ministerio' }).click();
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

test('a repeated ministry name shows why it was not created', async ({ page }) => {
  await signIn(page);
  await page.goto('/ministerios');

  await page.getByLabel('Nombre del ministerio nuevo').fill('ADMINISTRACIÓN');
  await page.getByRole('button', { name: 'Crear ministerio' }).click();

  await expect(page.locator('form').getByRole('alert')).toHaveText('Ya existe un ministerio con el nombre «Administración».');
});

test('rubros: the treasurer creates a payment and a transfer, edits them, deactivates and deletes', async ({ page }, testInfo) => {
  const payment = `Arriendo ${testInfo.project.name} ${testInfo.retry}`;
  const transfer = `Obra ${testInfo.project.name} ${testInfo.retry}`;
  const row = (name: string) => page.getByRole('listitem').filter({ hasText: name });
  await signIn(page);
  await goTo(page, 'Rubros');
  await expect(page.getByRole('heading', { name: 'Rubros', level: 1 })).toBeVisible();

  // The fixed ones are there, and are only edited.
  for (const name of ['Diezmo de diezmos', 'Nómina', 'Otros gastos']) {
    await expect(row(name).getByText('Fijo', { exact: true })).toBeVisible();
    await expect(row(name).getByRole('button')).toHaveText(['Editar']);
  }

  await createPayment(page, payment);
  await expect(row(payment)).toContainText('Pago · Administración');

  await page.getByRole('button', { name: 'Crear rubro' }).click();
  const form = page.getByRole('form', { name: 'Rubro nuevo' });
  await form.getByLabel('Nombre').fill(transfer);
  await form.getByText('Traslado a un fondo').click();
  await expect(form.getByLabel(/^Fondo de destino/).getByRole('option', { name: 'General', exact: true })).toHaveCount(0);
  await form.getByLabel(/^Fondo de destino/).selectOption('Diezmo de diezmos');
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(row(transfer)).toContainText('Traslado a Diezmo de diezmos');

  // The payment becomes a transfer, with another name.
  await row(payment).getByRole('button', { name: 'Editar' }).click();
  const edit = page.getByRole('form', { name: 'Editar rubro' });
  await edit.getByLabel('Nombre').fill(`${payment} nuevo`);
  await edit.getByText('Traslado a un fondo').click();
  await edit.getByLabel(/^Fondo de destino/).selectOption('Diezmo de diezmos');
  await edit.getByRole('button', { name: 'Guardar' }).click();
  await expect(row(`${payment} nuevo`)).toContainText('Traslado a Diezmo de diezmos');

  await row(transfer).getByRole('button', { name: 'Desactivar' }).click();
  await expect(row(transfer).getByText('Desactivado', { exact: true })).toBeVisible();
  await expect(row(transfer).getByRole('button', { name: 'Reactivar' })).toBeVisible();

  // Fits the screen: no sideways scroll on a phone or a laptop.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  for (const name of [`${payment} nuevo`, transfer]) {
    page.once('dialog', (dialog) => dialog.accept());
    await row(name).getByRole('button', { name: 'Borrar' }).click();
    await expect(row(name)).toHaveCount(0);
  }
});

test('a repeated rubro name shows why it was not created', async ({ page }) => {
  await signIn(page);
  await page.goto('/rubros');

  await page.getByRole('button', { name: 'Crear rubro' }).click();
  const form = page.getByRole('form', { name: 'Rubro nuevo' });
  await form.getByLabel('Nombre').fill('NÓMINA');
  await form.getByRole('button', { name: 'Guardar' }).click();

  await expect(form.getByRole('alert')).toHaveText('Ya existe un rubro con el nombre «Nómina».');
});
