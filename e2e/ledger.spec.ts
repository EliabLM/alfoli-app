import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { goTo } from './navigation';
import { accountBalances, entryLine, fundBalances, openRecord, pickAccount, pickFund, save } from './ledger-page';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

async function recordIncome(
  page: Page,
  income: { date: string; concept: string; amount: string; fund: string; account: 'Efectivo' | 'Nequi del tesorero' },
) {
  const form = await openRecord(page, 'Ingreso');
  await form.getByLabel('Monto').pressSequentially(income.amount);
  await pickFund(form, income.fund);
  await pickAccount(form, income.account);
  await form.getByLabel('Concepto').fill(income.concept);
  await form.getByLabel('Fecha').fill(income.date);
  await save(form, 'Ingreso');
  await expect(page.getByRole('status')).toContainText('Ingreso guardado.');
  await expect(entryLine(page, income.concept)).toBeVisible();
}

test('registrar un movimiento: the treasurer records a cash offering and a transfer and sees them, the most recent first, with their balance', async ({
  page,
}, testInfo) => {
  // Both projects (laptop and celular) and a retry share one database: one fund each.
  const tag = `${testInfo.project.name} ${testInfo.retry}`;
  const fund = `Ofrendas ${tag}`;
  await signIn(page);

  await page.goto('/fondos');
  await page.getByLabel('Nombre del fondo nuevo').fill(fund);
  await page.getByRole('button', { name: 'Crear fondo' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: fund })).toBeVisible();

  await goTo(page, 'Libro');
  await expect(page.getByRole('heading', { name: 'Libro', exact: true })).toBeVisible();

  // The amount is written with thousands separators while typing; closing does not save.
  const form = await openRecord(page, 'Ingreso');
  const amount = form.getByLabel('Monto');
  await amount.pressSequentially('150000');
  await expect(amount).toHaveValue('150.000');
  await form.getByRole('button', { name: 'Cerrar sin guardar' }).click();
  await expect(form).toHaveCount(0);

  await recordIncome(page, { date: '2026-12-06', concept: `Ofrenda culto ${tag}`, amount: '150000', fund, account: 'Efectivo' });
  await recordIncome(page, { date: '2026-12-07', concept: `Transferencia ${tag}`, amount: '80000', fund, account: 'Nequi del tesorero' });

  const offering = entryLine(page, `Ofrenda culto ${tag}`);
  await expect(offering).toContainText(fund);
  await expect(offering).toContainText('Efectivo');
  await expect(offering).toContainText('$150.000');
  const transfer = entryLine(page, `Transferencia ${tag}`);
  await expect(transfer).toContainText('Nequi del tesorero');
  await expect(transfer).toContainText('$80.000');
  await expect(page.getByText('6-dic-2026').filter({ visible: true }).first()).toBeVisible();

  // The most recent first: the transfer of the 7th is above the offering of the 6th.
  const lines = await page.getByRole('row').or(page.getByRole('listitem')).allTextContents();
  const transferAt = lines.findIndex((text) => text.includes(`Transferencia ${tag}`));
  const offeringAt = lines.findIndex((text) => text.includes(`Ofrenda culto ${tag}`));
  expect(transferAt).toBeGreaterThanOrEqual(0);
  expect(transferAt).toBeLessThan(offeringAt);

  const byFund = await fundBalances(page);
  await expect(byFund.getByRole('listitem').filter({ hasText: fund })).toContainText('$230.000');
  const byAccount = await accountBalances(page);
  await expect(byAccount.getByRole('listitem').filter({ hasText: 'Efectivo' })).toBeVisible();
  await expect(byAccount.getByRole('listitem').filter({ hasText: 'Nequi del tesorero' })).toBeVisible();

  // Fits the screen: no sideways scroll on a phone or a laptop.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('an incomplete income marks in red everything that is missing at once, and saves nothing', async ({ page }) => {
  await signIn(page);
  await page.goto('/libro');

  const form = await openRecord(page, 'Ingreso');
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();

  await expect(form.getByRole('alert')).toHaveText('Revise los campos marcados en rojo.');
  await expect(form.getByText('Escriba un monto mayor que cero.')).toBeVisible();
  await expect(form.getByText('Elija el fondo.')).toBeVisible();
  await expect(form.getByText('Escriba el concepto.')).toBeVisible();
  await expect(form.getByLabel('Monto')).toHaveAttribute('aria-invalid', 'true');
});

// --muted-foreground of each theme, whose AA contrast on --card guards theme-tokens.test.ts.
for (const [colorScheme, muted] of [
  ['light', 'rgb(96, 91, 82)'],
  ['dark', 'rgb(168, 162, 150)'],
] as const) {
  test(`the help of the amount is readable (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await signIn(page);
    await page.goto('/libro');
    const form = await openRecord(page, 'Gasto');

    const amount = form.getByLabel('Monto');
    await expect(amount).toHaveAttribute('placeholder', '0');
    expect(await amount.evaluate((input) => getComputedStyle(input, '::placeholder').color)).toBe(muted);
  });
}
