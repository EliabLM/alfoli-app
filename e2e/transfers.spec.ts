import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { accountBalances, entryLine, fundBalances, isPhone, openAccountTransfer, openRecord, pickAccount, pickFund, save } from './ledger-page';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

async function createFund(page: Page, name: string) {
  await page.goto('/fondos');
  await page.getByLabel('Nombre del fondo nuevo').fill(name);
  await page.getByRole('button', { name: 'Crear fondo' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: name })).toBeVisible();
}

test('traslados: moving money between funds and between accounts changes those balances and not the total', async ({
  page,
}, testInfo) => {
  // Both projects (laptop and celular) and a retry share one database: one pair of funds each.
  const tag = `${testInfo.project.name} ${testInfo.retry}`;
  const origin = `Origen ${tag}`;
  const destination = `Destino ${tag}`;
  await signIn(page);
  await createFund(page, origin);
  await createFund(page, destination);

  await goTo(page, 'Libro');
  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('400000');
  await pickFund(income, origin);
  await income.getByLabel('Concepto').fill(`Ofrenda de ${tag}`);
  await save(income, 'Ingreso');
  await expect(entryLine(page, `Ofrenda de ${tag}`)).toBeVisible();

  const byAccount = await accountBalances(page);
  const cashBefore = await byAccount.getByRole('listitem').filter({ hasText: 'Efectivo' }).textContent();
  const nequiBefore = await byAccount.getByRole('listitem').filter({ hasText: 'Nequi del tesorero' }).textContent();

  // Between funds: one row, neither income nor expense.
  const funds = page.getByRole('form', { name: 'Trasladar entre fondos' });
  await expectNoSidewaysScroll(page);
  const amount = funds.getByLabel('Monto');
  await amount.pressSequentially('150000');
  await expect(amount).toHaveValue('150.000');
  await funds.getByLabel('Fecha').fill('2026-12-09');
  await funds.getByLabel('Concepto').fill(`Traslado de fondos ${tag}`);
  await funds.getByLabel('Fondo de origen').selectOption({ label: origin });
  await funds.getByLabel('Fondo de destino').selectOption({ label: destination });
  await pickAccount(funds, 'Efectivo');
  await funds.getByRole('button', { name: 'Registrar traslado entre fondos' }).click();

  const fundRow = entryLine(page, `Traslado de fondos ${tag}`);
  await expect(fundRow).toBeVisible();
  await expect(page.getByText('9-dic-2026').filter({ visible: true }).first()).toBeVisible();
  await expect(fundRow).toContainText(`${origin} → ${destination}`);
  // The amount shows on the row, but not as income or expense.
  await expect(fundRow).toContainText('$150.000');
  if (!isPhone(page)) {
    await expect(fundRow.getByRole('cell').nth(5)).toHaveText('');
    await expect(fundRow.getByRole('cell').nth(6)).toHaveText('');
  }
  const byFund = await fundBalances(page);
  await expect(byFund.getByRole('listitem').filter({ hasText: origin })).toContainText('$250.000');
  await expect(byFund.getByRole('listitem').filter({ hasText: destination })).toContainText('$150.000');
  await expect((await accountBalances(page)).getByRole('listitem').filter({ hasText: 'Efectivo' })).toHaveText(cashBefore ?? '');

  // Between accounts: the fund does not change.
  const accounts = await openAccountTransfer(page);
  await accounts.getByLabel('Monto').pressSequentially('100000');
  await accounts.getByLabel('Concepto (opcional)').fill(`Consignación ${tag}`);
  await accounts.getByLabel('Fondo').selectOption({ label: destination });
  await pickAccount(accounts.getByRole('radiogroup', { name: 'Cuenta de origen' }), 'Efectivo');
  await pickAccount(accounts.getByRole('radiogroup', { name: 'Cuenta de destino' }), 'Nequi del tesorero');
  await accounts.getByRole('button', { name: 'Registrar traslado entre cuentas' }).click();
  await expect(accounts).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('Traslado registrado: $100.000 de Efectivo a Nequi del tesorero.');

  const accountRow = entryLine(page, `Consignación ${tag}`);
  await expect(accountRow).toBeVisible();
  await expect(accountRow).toContainText('Efectivo → Nequi del tesorero');
  await expect(accountRow).toContainText('$100.000');
  await expect((await fundBalances(page)).getByRole('listitem').filter({ hasText: destination })).toContainText('$150.000');
  await expect((await accountBalances(page)).getByRole('listitem').filter({ hasText: 'Nequi del tesorero' })).not.toHaveText(nequiBefore ?? '');

  // Fits the screen: no sideways scroll on a phone or a laptop.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('an incomplete or pointless transfer shows everything that is wrong at once', async ({ page }) => {
  await signIn(page);
  await page.goto('/libro');

  const funds = page.getByRole('form', { name: 'Trasladar entre fondos' });
  await funds.getByLabel('Concepto').fill('Sin monto');
  await funds.getByRole('button', { name: 'Registrar traslado entre fondos' }).click();
  await expect(funds.getByRole('alert')).toContainText('Falta el monto.');
  await expect(funds.getByRole('alert')).toContainText('Elija el fondo de origen.');
  await expect(funds.getByRole('alert')).toContainText('Elija el fondo de destino.');

  // Between accounts, what is missing is said before going to the server.
  const accounts = await openAccountTransfer(page);
  await accounts.getByRole('button', { name: 'Registrar traslado entre cuentas' }).click();
  await expect(accounts.getByText('Elija la cuenta de origen.')).toBeVisible();
  await expect(accounts.getByText('Elija la cuenta de destino.')).toBeVisible();
});
