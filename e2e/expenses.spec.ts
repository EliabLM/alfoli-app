import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { goTo } from './navigation';
import { entryLine, fundBalances, openRecord, pickAccount, pickFund, save } from './ledger-page';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

async function create(page: Page, link: string, noun: string, name: string) {
  await goTo(page, link);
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
  await goTo(page, 'Fondos');
  await page.getByLabel('Nombre del fondo nuevo').fill(fund);
  await page.getByRole('button', { name: 'Crear fondo' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: fund })).toBeVisible();
  await create(page, 'Rubros', 'rubro', lineItem);

  await goTo(page, 'Libro');
  const incomeForm = await openRecord(page, 'Ingreso');
  await incomeForm.getByLabel('Monto').pressSequentially('500000');
  await pickFund(incomeForm, fund);
  await incomeForm.getByLabel('Concepto').fill(`Ingreso para gastos ${tag}`);
  await save(incomeForm, 'Ingreso');
  await expect(entryLine(page, `Ingreso para gastos ${tag}`)).toBeVisible();

  let form = await openRecord(page, 'Gasto');
  const amount = form.getByLabel('Monto');
  await amount.pressSequentially('120000');
  await expect(amount).toHaveValue('120.000');
  await pickFund(form, fund);
  await form.getByLabel('Ministerio').selectOption({ label: 'Administración' });
  await form.getByLabel('Rubro').selectOption({ label: lineItem });
  await form.getByLabel('Concepto').fill(`Aseo del templo ${tag}`);
  await form.getByLabel('Fecha').fill('2026-12-08');
  await form.getByLabel('Pago a una persona vinculada a la tesorería').check();
  await save(form, 'Gasto');
  await expect(page.getByRole('status')).toContainText('Gasto guardado.');

  const row = entryLine(page, `Aseo del templo ${tag}`).first();
  await expect(row).toBeVisible();
  await expect(row).toContainText('Administración');
  await expect(row).toContainText(lineItem);
  await expect(row).toContainText('Persona vinculada');
  await expect(row).toContainText('$120.000');
  await expect(page.getByText('8-dic-2026').filter({ visible: true }).first()).toBeVisible();

  // A second expense that is not a related-party payment, from the Nequi.
  form = await openRecord(page, 'Gasto');
  await form.getByLabel('Monto').pressSequentially('30000');
  await pickFund(form, fund);
  await form.getByLabel('Ministerio').selectOption({ label: 'Administración' });
  await pickAccount(form, 'Nequi del tesorero');
  await form.getByLabel('Concepto').fill(`Papelería ${tag}`);
  await save(form, 'Gasto');
  await expect(entryLine(page, `Papelería ${tag}`)).toBeVisible();

  const byFund = await fundBalances(page);
  await expect(byFund.getByRole('listitem').filter({ hasText: fund })).toContainText('$350.000');

  // The related-party payments are listed apart: only the marked one.
  const apart = page.getByRole('region', { name: 'Pagos a personas vinculadas' });
  await expect(apart.getByRole('row').filter({ hasText: `Aseo del templo ${tag}` })).toBeVisible();
  await expect(apart.getByText(`Papelería ${tag}`)).toHaveCount(0);

  // Fits the screen: no sideways scroll on a phone or a laptop.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('an incomplete expense marks in red everything that is missing at once', async ({ page }) => {
  await signIn(page);
  await page.goto('/libro');

  const form = await openRecord(page, 'Gasto');
  await form.getByLabel('Concepto').fill('Sin monto');
  await form.getByRole('button', { name: 'Guardar gasto' }).click();

  await expect(form.getByRole('alert')).toHaveText('Revise los campos marcados en rojo.');
  await expect(form.getByText('Escriba un monto mayor que cero.')).toBeVisible();
  await expect(form.getByText('Elija el fondo.')).toBeVisible();
  await expect(form.getByText('Elija el ministerio que gasta.')).toBeVisible();
  await expect(form.getByLabel('Ministerio')).toHaveAttribute('aria-invalid', 'true');
});
