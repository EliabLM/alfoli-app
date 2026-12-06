import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

async function create(page: Page, link: string, noun: string, name: string) {
  await page.getByRole('link', { name: link }).click();
  await page.getByLabel(`Nombre del ${noun} nuevo`).fill(name);
  await page.getByRole('button', { name: `Crear ${noun}` }).click();
  await expect(page.getByRole('listitem').filter({ hasText: name })).toBeVisible();
}

test('registrar un gasto: the treasurer records expenses, sees the balances go down and the related-party payments apart', async ({
  page,
}, testInfo) => {
  // Both projects (laptop and celular) and a retry share one database: one name each.
  const tag = `${testInfo.project.name} ${testInfo.retry}`;
  const fund = `Fondo de gastos ${tag}`;
  const lineItem = `Aseo ${tag}`;
  await signIn(page);
  await page.getByRole('link', { name: 'Fondos' }).click();
  await page.getByLabel('Nombre del fondo nuevo').fill(fund);
  await page.getByRole('button', { name: 'Crear fondo' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: fund })).toBeVisible();
  await create(page, 'Rubros', 'rubro', lineItem);

  await page.getByRole('link', { name: 'Libro' }).click();
  const incomeForm = page.getByRole('form', { name: 'Registrar un ingreso' });
  await incomeForm.getByLabel('Concepto').fill(`Ingreso para gastos ${tag}`);
  await incomeForm.getByLabel('Monto').pressSequentially('500000');
  await incomeForm.getByRole('radio', { name: fund, exact: true }).check({ force: true });
  await incomeForm.getByLabel('Efectivo').check({ force: true });
  await incomeForm.getByRole('button', { name: 'Registrar ingreso' }).click();
  await expect(page.getByRole('row').filter({ hasText: `Ingreso para gastos ${tag}` })).toBeVisible();

  const form = page.getByRole('form', { name: 'Registrar un gasto' });
  const amount = form.getByLabel('Monto');
  await amount.pressSequentially('120000');
  await expect(amount).toHaveValue('120.000');
  await form.getByLabel('Fecha').fill('2026-12-08');
  await form.getByLabel('Concepto').fill(`Aseo del templo ${tag}`);
  await form.getByLabel('Fondo').selectOption({ label: fund });
  await form.getByLabel('Ministerio').selectOption({ label: 'Administración' });
  await form.getByLabel('Rubro').selectOption({ label: lineItem });
  await form.getByLabel('Efectivo').check();
  await form.getByLabel('Pago a una persona vinculada a la tesorería').check();
  await form.getByRole('button', { name: 'Registrar gasto' }).click();

  const row = page.getByRole('row').filter({ hasText: `Aseo del templo ${tag}` }).first();
  await expect(row).toBeVisible();
  await expect(row).toContainText('8/12/2026');
  await expect(row).toContainText('Administración');
  await expect(row).toContainText(lineItem);
  await expect(row).toContainText('Persona vinculada');
  await expect(row.getByRole('cell').nth(3)).toHaveText('$ 120.000');

  // A second expense that is not a related-party payment, by transfer.
  await form.getByLabel('Monto').pressSequentially('30000');
  await form.getByLabel('Concepto').fill(`Papelería ${tag}`);
  await form.getByLabel('Fondo').selectOption({ label: fund });
  await form.getByLabel('Ministerio').selectOption({ label: 'Administración' });
  await form.getByLabel('Transferencia').check();
  await form.getByRole('button', { name: 'Registrar gasto' }).click();
  await expect(page.getByRole('row').filter({ hasText: `Papelería ${tag}` })).toBeVisible();

  const byFund = page.getByRole('region', { name: 'Saldo por fondo' });
  await expect(byFund.getByRole('listitem').filter({ hasText: fund })).toContainText('$ 350.000');

  // The related-party payments are listed apart: only the marked one.
  const apart = page.getByRole('region', { name: 'Pagos a personas vinculadas' });
  await expect(apart.getByRole('row').filter({ hasText: `Aseo del templo ${tag}` })).toBeVisible();
  await expect(apart.getByText(`Papelería ${tag}`)).toHaveCount(0);

  // Fits the screen: no sideways scroll on a phone or a laptop.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('an incomplete expense shows everything that is missing at once', async ({ page }) => {
  await signIn(page);
  await page.goto('/libro');

  const form = page.getByRole('form', { name: 'Registrar un gasto' });
  await form.getByLabel('Concepto').fill('Sin monto');
  await form.getByLabel('Efectivo').check();
  await form.getByRole('button', { name: 'Registrar gasto' }).click();

  await expect(form.getByRole('alert')).toContainText('Falta el monto.');
  await expect(form.getByRole('alert')).toContainText('Elige el fondo.');
  await expect(form.getByRole('alert')).toContainText('Elige el ministerio.');
});
