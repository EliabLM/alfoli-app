import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll } from './layout';
import { openRecord, pickAccount, pickFund, save } from './ledger-page';
import { goTo } from './navigation';
import { addPastorNequi, registerChurch, signInAndAccept } from './own-church';

// Invented figures: never those of a church.

async function recordOffering(page: Page, amount: string, account: 'Efectivo' | 'Nequi del tesorero' | 'Nequi del pastor') {
  const form = await openRecord(page, 'Ingreso');
  await form.getByLabel('Monto').pressSequentially(amount);
  await pickFund(form, 'Ofrenda');
  await pickAccount(form, account);
  await save(form, 'Ingreso');
}

test('reparto: fills the distribution from the template, keeps it while open and the next one starts from it', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Reparto', 'Rosa Reparto', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await addPastorNequi(church.email);
  await signInAndAccept(page, church);
  await page.goto('/libro');
  await recordOffering(page, '3000000', 'Efectivo');
  await recordOffering(page, '1000000', 'Nequi del pastor');

  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const distribution = page.getByRole('region', { name: 'Reparto', exact: true });
  await expect(distribution).toContainText('Es el primer reparto: salen todos los rubros activos en cero.');

  // The steps of the meeting lead to each part, the real money too on a phone, where it is a tab of the count.
  const steps = page.getByRole('navigation', { name: 'Pasos' });
  await steps.getByRole('link', { name: '2 Plata real' }).click();
  await expect(page.getByRole('region', { name: 'Plata real' })).toBeInViewport();
  await steps.getByRole('link', { name: '3 Reparto' }).click();
  await expect(steps.getByRole('link', { name: '3 Reparto' })).toHaveAttribute('aria-current', 'step');
  await expect(distribution.getByRole('heading', { name: 'Reparto' })).toBeInViewport();
  // On a very wide screen the lines are a table, as in the Design; narrower, one card each.
  const header = distribution.getByTestId('lines-header');
  await expect(header).toBeHidden();
  const left = distribution.getByRole('region', { name: 'Lo que queda' });
  await expect(left.getByTestId('left')).toHaveText('$4.000.000');
  // Otros gastos is for one fortnight: it is not in the template.
  await expect(distribution.getByRole('group')).toHaveCount(2);

  const payroll = distribution.getByRole('group', { name: /^Nómina/ });
  await payroll.getByLabel('Concepto de Nómina').fill('Pastor Samuel Ortiz');
  await payroll.getByLabel('Monto de Pastor Samuel Ortiz en Efectivo').pressSequentially('1800000');
  await expect(left.getByTestId('left')).toHaveText('$2.200.000');
  await payroll.getByLabel('Cuenta de Pastor Samuel Ortiz').selectOption({ label: 'Nequi del pastor' });
  await expect(left.getByRole('listitem').filter({ hasText: 'Nequi del pastor' })).toContainText('−$800.000');

  await distribution.getByLabel('Agregar línea').selectOption({ label: 'Otros gastos' });
  await distribution.getByRole('button', { name: 'Agregar' }).click();
  const others = distribution.getByRole('group', { name: /^Otros gastos/ });
  await others.getByLabel('Monto de Otros gastos en Efectivo').pressSequentially('150000');
  await expect(others.getByRole('alert')).toHaveText('Escriba el concepto: en Otros gastos es obligatorio.');
  await others.getByLabel('Concepto de Otros gastos').fill('Ayuda por calamidad');
  await expect(others.getByRole('alert')).toHaveCount(0);

  await distribution.getByRole('button', { name: 'Quitar la línea Diezmo de diezmos' }).click();
  await expect(distribution.getByRole('group', { name: 'Diezmo de diezmos' })).toHaveCount(0);
  await expect(distribution.getByRole('status').filter({ hasText: 'Guardado' })).toHaveText('Guardado · la conciliación sigue abierta');
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('reparto.png'), fullPage: true });
  if (testInfo.project.name === 'laptop') {
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: 1600, height: size.height });
    await expect(header).toHaveText(/Rubro\s*Concepto\s*Cuenta y monto\s*Total/i);
    await expect(distribution.getByRole('group', { name: /^Nómina/ }).getByText('$1.800.000', { exact: true })).toBeVisible();
    await expectNoSidewaysScroll(page);
    await page.screenshot({ path: testInfo.outputPath('reparto-ancho.png'), fullPage: true });
    await page.setViewportSize(size);
  }

  // It is there when the treasurer comes back.
  await page.reload();
  await expect(distribution.getByRole('group')).toHaveCount(2);
  await expect(payroll.getByLabel('Concepto de Nómina')).toHaveValue('Pastor Samuel Ortiz');
  await expect(payroll.getByLabel('Monto de Pastor Samuel Ortiz en Nequi del pastor')).toHaveValue('1.800.000');
  await expect(others.getByLabel('Concepto de Otros gastos')).toHaveValue('Ayuda por calamidad');
  await expect(distribution.getByRole('region', { name: 'Totales' }).getByTestId('distributed')).toHaveText('$1.950.000');

  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(distribution).toHaveCount(0);

  // The next one starts from the last closed, without Otros gastos.
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  await expect(distribution).toContainText('Sale lleno con el último reparto cerrado.');
  await expect(distribution.getByRole('group')).toHaveCount(1);
  await expect(payroll.getByLabel('Concepto de Nómina')).toHaveValue('Pastor Samuel Ortiz');
  await expect(payroll.getByLabel('Monto de Pastor Samuel Ortiz en Nequi del pastor')).toHaveValue('1.800.000');
});
