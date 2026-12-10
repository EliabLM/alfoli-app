import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { entryLine, fundBalances, openRecord, pickFund, save } from './ledger-page';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

test('editar y borrar un pendiente: the treasurer corrects an income and then deletes it, and the book and the balances follow', async ({
  page,
}, testInfo) => {
  // Both projects (laptop and celular) and a retry share one database: one fund each.
  const tag = `${testInfo.project.name} ${testInfo.retry}`;
  const fund = `Pendientes ${tag}`;
  const concept = `Venta de empanadas ${tag}`;
  await signIn(page);

  await page.goto('/fondos');
  await page.getByLabel('Nombre del fondo nuevo').fill(fund);
  await page.getByRole('button', { name: 'Crear fondo' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: fund })).toBeVisible();

  await page.goto('/libro');
  // An income that stays: an empty book shows no balances, and this test may run
  // on a database where no other test has left an entry (CI shards).
  const kept = await openRecord(page, 'Ingreso');
  await kept.getByLabel('Monto').pressSequentially('10000');
  await pickFund(kept, fund);
  await kept.getByLabel('Concepto').fill(`Rifa ${tag}`);
  await save(kept, 'Ingreso');

  const form = await openRecord(page, 'Ingreso');
  await form.getByLabel('Monto').pressSequentially('120000');
  await pickFund(form, fund);
  await form.getByLabel('Concepto').fill(concept);
  await save(form, 'Ingreso');
  const row = entryLine(page, concept);
  await expect(row).toContainText('$120.000');
  await expect(row).toContainText('Pendiente');
  await expect((await fundBalances(page)).getByRole('listitem').filter({ hasText: fund })).toContainText('$130.000');

  // Edit: the form starts with what is saved.
  await row.getByRole('link', { name: 'Editar' }).click();
  const edit = page.getByRole('form', { name: 'Editar movimiento' });
  await expect(edit.getByLabel('Concepto')).toHaveValue(concept);
  await expect(edit.getByLabel('Monto')).toHaveValue('120.000');

  // A rejected edit keeps what was typed and says why.
  await edit.getByLabel('Concepto').fill('');
  await edit.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(edit.getByText('Escriba el concepto.')).toBeVisible();

  await edit.getByLabel('Concepto').fill(`${concept} corregida`);
  await edit.getByLabel('Monto').fill('');
  await edit.getByLabel('Monto').pressSequentially('95000');
  await edit.getByRole('radio', { name: /^Nequi del tesorero/ }).check({ force: true });
  await edit.getByRole('button', { name: 'Guardar cambios' }).click();

  await expect(page.getByRole('heading', { name: 'Libro', exact: true })).toBeVisible();
  const corrected = entryLine(page, `${concept} corregida`);
  await expect(corrected).toContainText('$95.000');
  await expect(corrected).toContainText('Nequi del tesorero');
  await expect((await fundBalances(page)).getByRole('listitem').filter({ hasText: fund })).toContainText('$105.000');

  // Delete: asks first, and cancelling keeps it.
  await corrected.getByRole('link', { name: 'Editar' }).click();
  await page.getByRole('button', { name: 'Borrar movimiento' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Borrar movimiento' });
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Borrar movimiento' }).click();
  await page.getByRole('alertdialog', { name: 'Borrar movimiento' }).getByRole('button', { name: 'Borrar' }).click();

  await expect(page.getByRole('heading', { name: 'Libro', exact: true })).toBeVisible();
  await expect(entryLine(page, concept)).toHaveCount(0);
  await expect((await fundBalances(page)).getByRole('listitem').filter({ hasText: fund })).toContainText('$10.000');

  // Fits the screen: no sideways scroll on a phone or a laptop.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('an entry that does not exist sends back to the book', async ({ page }) => {
  await signIn(page);
  await page.goto('/libro/8f2d3c9e-0000-4000-8000-000000000000/editar');
  await expect(page).toHaveURL(/\/libro$/);
});
