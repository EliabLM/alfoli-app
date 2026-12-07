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

async function createFund(page: Page, name: string) {
  await page.goto('/fondos');
  await page.getByLabel('Nombre del fondo nuevo').fill(name);
  await page.getByRole('button', { name: 'Crear fondo' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: name })).toBeVisible();
}

test('traslados: moving money between funds and between channels changes those balances and not the total', async ({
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
  const income = page.getByRole('form', { name: 'Registrar un ingreso' });
  await income.getByLabel('Concepto').fill(`Ofrenda de ${tag}`);
  await income.getByLabel('Monto').pressSequentially('400000');
  await income.getByRole('radio', { name: origin, exact: true }).check({ force: true });
  await income.getByLabel('Efectivo').check({ force: true });
  await income.getByRole('button', { name: 'Registrar ingreso' }).click();
  await expect(page.getByRole('row').filter({ hasText: `Ofrenda de ${tag}` })).toBeVisible();

  const byFund = page.getByRole('region', { name: 'Saldo por fondo' });
  const byChannel = page.getByRole('region', { name: 'Saldo por medio' });
  const cashBefore = await byChannel.getByRole('listitem').filter({ hasText: 'Efectivo' }).textContent();
  const transferBefore = await byChannel.getByRole('listitem').filter({ hasText: 'Transferencia' }).textContent();

  // Between funds: one row, neither income nor expense.
  const funds = page.getByRole('form', { name: 'Trasladar entre fondos' });
  const amount = funds.getByLabel('Monto');
  await amount.pressSequentially('150000');
  await expect(amount).toHaveValue('150.000');
  await funds.getByLabel('Fecha').fill('2026-12-09');
  await funds.getByLabel('Concepto').fill(`Traslado de fondos ${tag}`);
  await funds.getByLabel('Fondo de origen').selectOption({ label: origin });
  await funds.getByLabel('Fondo de destino').selectOption({ label: destination });
  await funds.getByLabel('Efectivo').check();
  await funds.getByRole('button', { name: 'Registrar traslado entre fondos' }).click();

  const fundRow = page.getByRole('row').filter({ hasText: `Traslado de fondos ${tag}` });
  await expect(fundRow).toBeVisible();
  await expect(fundRow).toContainText('9/12/2026');
  await expect(fundRow).toContainText(`${origin} → ${destination}`);
  // The amount shows on the row, but not as income or expense.
  await expect(fundRow).toContainText('$150.000');
  await expect(fundRow.getByRole('cell').nth(2)).toHaveText('');
  await expect(fundRow.getByRole('cell').nth(3)).toHaveText('');
  await expect(byFund.getByRole('listitem').filter({ hasText: origin })).toContainText('$250.000');
  await expect(byFund.getByRole('listitem').filter({ hasText: destination })).toContainText('$150.000');
  await expect(byChannel.getByRole('listitem').filter({ hasText: 'Efectivo' })).toHaveText(cashBefore ?? '');

  // Between channels: the fund does not change.
  const channels = page.getByRole('form', { name: 'Trasladar entre medios' });
  await channels.getByLabel('Monto').pressSequentially('100000');
  await channels.getByLabel('Fecha').fill('2026-12-10');
  await channels.getByLabel('Concepto').fill(`Consignación ${tag}`);
  await channels.getByLabel('Fondo').selectOption({ label: destination });
  await channels.getByLabel('Medio de origen').selectOption('CASH');
  await channels.getByLabel('Medio de destino').selectOption('TRANSFER');
  await channels.getByRole('button', { name: 'Registrar traslado entre medios' }).click();

  const channelRow = page.getByRole('row').filter({ hasText: `Consignación ${tag}` });
  await expect(channelRow).toBeVisible();
  await expect(channelRow).toContainText(`${destination} · Efectivo → Transferencia`);
  await expect(channelRow).toContainText('$100.000');
  await expect(byFund.getByRole('listitem').filter({ hasText: destination })).toContainText('$150.000');
  await expect(byChannel.getByRole('listitem').filter({ hasText: 'Transferencia' })).not.toHaveText(transferBefore ?? '');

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
  await expect(funds.getByRole('alert')).toContainText('Elige el fondo de origen.');
  await expect(funds.getByRole('alert')).toContainText('Elige el fondo de destino.');

  const channels = page.getByRole('form', { name: 'Trasladar entre medios' });
  await channels.getByLabel('Medio de origen').selectOption('CASH');
  await channels.getByLabel('Medio de destino').selectOption('CASH');
  await channels.getByRole('button', { name: 'Registrar traslado entre medios' }).click();
  await expect(channels.getByRole('alert')).toContainText('El medio de origen y el de destino deben ser distintos.');
});
