import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { accountBalances, entryLine, openAccountTransfer, openRecord, pickAccount, pickFund, save } from './ledger-page';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

test('traslados: moving money between accounts changes their balances and not the total', async ({ page }, testInfo) => {
  // Both projects (laptop and celular) and a retry share one church: each line has its own concept.
  const tag = `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`;
  await signIn(page);

  await goTo(page, 'Libro');
  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('400000');
  await pickFund(income, 'Ofrenda');
  await income.getByLabel('Concepto').fill(`Ofrenda de ${tag}`);
  await save(income, 'Ingreso');
  await expect(entryLine(page, `Ofrenda de ${tag}`)).toBeVisible();

  // The Libro is the book of the fund General (issue 173): money moves between funds only in the distribution.
  await expect(page.getByRole('form', { name: 'Trasladar entre fondos' })).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  const byAccount = await accountBalances(page);
  const total = byAccount.getByText(/^Total/);
  const totalBefore = await total.textContent();
  const nequiBefore = await byAccount.getByRole('listitem').filter({ hasText: 'Nequi del tesorero' }).textContent();

  const accounts = await openAccountTransfer(page);
  await expect(accounts.getByLabel('Fondo')).toHaveCount(0);
  await accounts.getByLabel('Monto').pressSequentially('100000');
  await accounts.getByLabel('Concepto (opcional)').fill(`Consignación ${tag}`);
  await pickAccount(accounts.getByRole('radiogroup', { name: 'Cuenta de origen' }), 'Efectivo');
  await pickAccount(accounts.getByRole('radiogroup', { name: 'Cuenta de destino' }), 'Nequi del tesorero');
  await accounts.getByRole('button', { name: 'Registrar traslado entre cuentas' }).click();
  await expect(accounts).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('Traslado registrado: $100.000 de Efectivo a Nequi del tesorero.');

  const accountRow = entryLine(page, `Consignación ${tag}`);
  await expect(accountRow).toBeVisible();
  await expect(accountRow).toContainText('Efectivo → Nequi del tesorero');
  await expect(accountRow).toContainText('$100.000');
  await expect((await accountBalances(page)).getByRole('listitem').filter({ hasText: 'Nequi del tesorero' })).not.toHaveText(nequiBefore ?? '');
  await expect(total).toHaveText(totalBefore ?? '');

  // Fits the screen: no sideways scroll on a phone or a laptop.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('an incomplete transfer between accounts says what is missing before going to the server', async ({ page }) => {
  await signIn(page);
  await page.goto('/libro');

  const accounts = await openAccountTransfer(page);
  await accounts.getByRole('button', { name: 'Registrar traslado entre cuentas' }).click();
  await expect(accounts.getByText('Elija la cuenta de origen.')).toBeVisible();
  await expect(accounts.getByText('Elija la cuenta de destino.')).toBeVisible();
});
