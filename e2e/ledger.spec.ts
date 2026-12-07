import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { goTo } from './navigation';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

async function recordIncome(
  page: Page,
  income: { date: string; concept: string; amount: string; fund: string; channel: 'Efectivo' | 'Transferencia' },
) {
  const form = page.getByRole('form', { name: 'Registrar un ingreso' });
  await form.getByLabel('Fecha').fill(income.date);
  await form.getByLabel('Concepto').fill(income.concept);
  await form.getByLabel('Monto').pressSequentially(income.amount);
  await form.getByRole('radio', { name: income.fund, exact: true }).check({ force: true });
  await form.getByLabel(income.channel).check({ force: true });
  await form.getByRole('button', { name: 'Registrar ingreso' }).click();
  await expect(page.getByRole('row').filter({ hasText: income.concept })).toBeVisible();
}

test('registrar un movimiento: the treasurer records a cash offering and a transfer and sees them with their balance', async ({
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

  // The amount is written with thousands separators while typing.
  const amount = page.getByRole('form', { name: 'Registrar un ingreso' }).getByLabel('Monto');
  await amount.pressSequentially('150000');
  await expect(amount).toHaveValue('150.000');
  await amount.fill('');

  await recordIncome(page, { date: '2026-12-06', concept: `Ofrenda culto ${tag}`, amount: '150000', fund, channel: 'Efectivo' });
  await recordIncome(page, { date: '2026-12-07', concept: `Transferencia ${tag}`, amount: '80000', fund, channel: 'Transferencia' });

  const offering = page.getByRole('row').filter({ hasText: `Ofrenda culto ${tag}` });
  await expect(offering).toContainText('6/12/2026');
  await expect(offering).toContainText(fund);
  await expect(offering).toContainText('Efectivo');
  await expect(offering.getByRole('cell').nth(2)).toHaveText('$150.000');
  const transfer = page.getByRole('row').filter({ hasText: `Transferencia ${tag}` });
  await expect(transfer).toContainText('Transferencia');
  await expect(transfer.getByRole('cell').nth(2)).toHaveText('$80.000');

  const byFund = page.getByRole('region', { name: 'Saldo por fondo' });
  await expect(byFund.getByRole('listitem').filter({ hasText: fund })).toContainText('$230.000');
  const byChannel = page.getByRole('region', { name: 'Saldo por medio' });
  await expect(byChannel.getByRole('listitem').filter({ hasText: 'Efectivo' })).toBeVisible();
  await expect(byChannel.getByRole('listitem').filter({ hasText: 'Transferencia' })).toBeVisible();

  // Fits the screen: no sideways scroll on a phone or a laptop.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('an incomplete income shows everything that is missing at once', async ({ page }) => {
  await signIn(page);
  await page.goto('/libro');

  const form = page.getByRole('form', { name: 'Registrar un ingreso' });
  await form.getByLabel('Concepto').fill('Sin monto');
  await form.getByLabel('Efectivo').check({ force: true });
  await form.getByRole('button', { name: 'Registrar ingreso' }).click();

  await expect(form.getByRole('alert')).toContainText('Falta el monto.');
  await expect(form.getByRole('alert')).toContainText('Elija el fondo.');
});
