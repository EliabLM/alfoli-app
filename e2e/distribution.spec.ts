import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll } from './layout';
import { entryLine, openRecord, pickAccount, pickFund, save } from './ledger-page';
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

test('reparto: fills the distribution from the template, keeps it while open, passes it to the book and the next one starts from it', async ({ page }, testInfo) => {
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
  await expect(left.getByRole('listitem').filter({ hasText: 'Nequi del pastor' })).toContainText('Faltan $800.000');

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

  // Closing passed each line with money to the book, and the minutes read it part by part (issue 165).
  await page.getByRole('region', { name: 'Conciliaciones cerradas' }).getByRole('link', { name: /Ver acta/ }).first().click();
  const minutes = page.getByRole('region', { name: 'Reparto', exact: true });
  await expect(minutes.getByRole('listitem')).toHaveText([
    /^Pastor Samuel OrtizNómina · Pago\$1\.800\.000Nequi del pastor$/,
    /^Ayuda por calamidadOtros gastos · Pago\$150\.000Efectivo$/,
  ]);
  const minutesLeft = minutes.getByRole('group', { name: 'Lo que queda' });
  await expect(minutesLeft).toContainText('Total repartido$1.950.000');
  await expect(minutesLeft).toContainText('Queda en Nequi del pastor−$800.000');
  await page.screenshot({ path: testInfo.outputPath('acta-reparto.png'), fullPage: true });
  await goTo(page, 'Libro');
  await expect(entryLine(page, 'Pastor Samuel Ortiz')).toContainText('1.800.000');
  await expect(entryLine(page, 'Ayuda por calamidad')).toContainText('150.000');
  await goTo(page, 'Conciliar');

  // The next one starts from the last closed, without Otros gastos; the tithe of tithes is always first, even if it was taken out.
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  await expect(distribution).toContainText('Sale lleno con el último reparto cerrado.');
  await expect(distribution.getByRole('group')).toHaveCount(2);
  await expect(distribution.getByRole('group').first()).toHaveAccessibleName('Diezmo de diezmos');
  await expect(payroll.getByLabel('Concepto de Nómina')).toHaveValue('Pastor Samuel Ortiz');
  await expect(payroll.getByLabel('Monto de Pastor Samuel Ortiz en Nequi del pastor')).toHaveValue('1.800.000');
});

test('reparto: divides the pay of the pastor between Efectivo and a Nequi, warns of an overdraft and still closes', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Dividir', 'Diana Divide', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await addPastorNequi(church.email);
  await signInAndAccept(page, church);
  await page.goto('/libro');
  await recordOffering(page, '3000000', 'Efectivo');
  await recordOffering(page, '1000000', 'Nequi del pastor');

  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const distribution = page.getByRole('region', { name: 'Reparto', exact: true });
  const left = distribution.getByRole('region', { name: 'Lo que queda' });
  const leftIn = (account: string) => left.getByRole('listitem').filter({ hasText: account });

  const payroll = distribution.getByRole('group', { name: /^Nómina/ });
  await payroll.getByLabel('Concepto de Nómina').fill('Pastor Samuel Ortiz');
  await payroll.getByLabel('Monto de Pastor Samuel Ortiz en Efectivo').pressSequentially('1800000');
  await payroll.getByRole('button', { name: 'Dividir' }).click();
  await payroll.getByLabel('Cuenta de Pastor Samuel Ortiz, parte 2').selectOption({ label: 'Nequi del pastor' });
  await payroll.getByLabel('Monto de Pastor Samuel Ortiz en Nequi del pastor').pressSequentially('1200000');
  await expect(payroll.getByTestId('line-total-parts')).toHaveText('Total de la línea $3.000.000');
  await expect(leftIn('Efectivo')).toContainText('$1.200.000');
  await expect(leftIn('Nequi del pastor')).toContainText('Faltan $200.000');
  const warning = distribution.getByTestId('overdraft');
  await expect(warning).toHaveText('Faltan $200.000 en Nequi del pastor. Cambie la cuenta de alguna línea o baje un monto. No impide cerrar.');
  await expect(distribution.getByRole('status').filter({ hasText: 'Guardado' })).toHaveText('Guardado · la conciliación sigue abierta');
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('reparto-dividido.png'), fullPage: true });
  if (testInfo.project.name === 'laptop') {
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: 1600, height: size.height });
    await expect(warning).toBeVisible();
    await expectNoSidewaysScroll(page);
    await page.screenshot({ path: testInfo.outputPath('reparto-dividido-ancho.png'), fullPage: true });
    await page.setViewportSize(size);
  }

  await page.reload();
  await expect(payroll.getByLabel('Monto de Pastor Samuel Ortiz en Efectivo')).toHaveValue('1.800.000');
  await expect(payroll.getByLabel('Monto de Pastor Samuel Ortiz en Nequi del pastor')).toHaveValue('1.200.000');

  // The warning does not keep the reconciliation from closing.
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(distribution).toHaveCount(0);

  // The next one brings the line divided the same way.
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  await expect(payroll.getByLabel('Monto de Pastor Samuel Ortiz en Efectivo')).toHaveValue('1.800.000');
  await expect(payroll.getByLabel('Monto de Pastor Samuel Ortiz en Nequi del pastor')).toHaveValue('1.200.000');
  await payroll.getByRole('button', { name: 'Quitar la parte de Nequi del pastor' }).click();
  await expect(payroll.getByTestId('line-total-parts')).toHaveCount(0);
});
