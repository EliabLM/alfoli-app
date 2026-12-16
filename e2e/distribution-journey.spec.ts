import { expect, test } from '@playwright/test';
import { addMember } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { entryLine, openRecord, pickAccount, pickFund, recordIncome, recordInTheBook, save } from './ledger-page';
import { createPayment } from './line-items-page';
import { goTo } from './navigation';
import { addPastorNequi, enterAsNewPastor, registerChurch, signInAndAccept } from './own-church';
import { openWithProposal } from './open-reconciliation';

test('reparto de punta a punta: rubros, plantilla, sobregiro, cierre, libro, acta, la siguiente y el pastor', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const church = registerChurch('Reparto completo', 'Rosa Completa', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await addPastorNequi(church.email);
  await signInAndAccept(page, church);
  await addMember(page, 'Familia Ríos Prueba');

  await page.goto('/rubros');
  await createPayment(page, 'Arriendo');
  await goTo(page, 'Fondos');
  await page.getByRole('button', { name: 'Crear fondo' }).first().click();
  const newFund = page.getByRole('dialog', { name: 'Crear fondo' });
  await newFund.getByLabel('Nombre').fill('Construcción');
  await newFund.getByRole('button', { name: 'Crear fondo' }).click();
  await expect(newFund).toHaveCount(0);
  await page.goto('/rubros');
  await expect(page.getByRole('listitem').filter({ hasText: 'Traslado a Construcción' })).toBeVisible();

  await page.goto('/libro');
  for (const [amount, account] of [['2000000', 'Efectivo'], ['1000000', 'Nequi del pastor']] as const) {
    const income = await openRecord(page, 'Ingreso');
    await income.getByLabel('Monto').pressSequentially(amount);
    await pickFund(income, 'Ofrenda');
    await pickAccount(income, account);
    await save(income, 'Ingreso');
  }
  await recordIncome(page, { kind: 'Diezmo', amount: '1456789', member: 'Familia Ríos Prueba' });

  await goTo(page, 'Conciliar');
  await openWithProposal(page);
  const distribution = page.getByRole('region', { name: 'Reparto', exact: true });
  const group = (name: string | RegExp) => distribution.getByRole('group', { name });
  const tithe = group('Diezmo de diezmos');
  await expect(distribution.getByRole('group').first()).toHaveAccessibleName('Diezmo de diezmos');
  await expect(tithe).toContainText('Propuesto: 10 % de los diezmos ($1.456.789), truncado a miles.');
  await expect(tithe.getByLabel('Monto de Diezmo de diezmos en Efectivo')).toHaveValue('145.000');
  await group('Arriendo').getByLabel('Monto de Arriendo en Efectivo').pressSequentially('500000');
  await group('Construcción').getByLabel('Monto de Construcción en Efectivo').pressSequentially('200000');

  const payroll = group(/^Nómina/);
  await payroll.getByLabel('Concepto de Nómina').fill('Pastor Samuel Ortiz');
  await payroll.getByLabel('Monto de Pastor Samuel Ortiz en Efectivo').pressSequentially('1000000');
  await payroll.getByRole('button', { name: 'Dividir' }).click();
  await payroll.getByLabel('Cuenta de Pastor Samuel Ortiz, parte 2').selectOption({ label: 'Nequi del pastor' });
  const nequi = payroll.getByLabel('Monto de Pastor Samuel Ortiz en Nequi del pastor');
  await nequi.pressSequentially('1200000');
  await expect(distribution.getByTestId('overdraft')).toContainText('Faltan $200.000 en Nequi del pastor.');
  await nequi.fill('');
  await nequi.pressSequentially('1000000');
  await expect(distribution.getByTestId('overdraft')).toHaveCount(0);
  await expect(distribution.getByRole('region', { name: 'Totales' }).getByTestId('distributed')).toHaveText('$2.845.000');
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('reparto-completo.png'), fullPage: true });

  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(distribution).toHaveCount(0);

  await page.getByRole('region', { name: 'Conciliaciones cerradas' }).getByRole('link', { name: /Ver acta/ }).first().click();
  const minutes = page.getByRole('region', { name: 'Reparto', exact: true });
  await expect(minutes.getByRole('listitem').first()).toContainText('Diezmo de diezmos');
  await expect(minutes.getByRole('listitem').first()).toContainText('$145.000');
  for (const text of ['Pastor Samuel Ortiz', 'Arriendo', 'Construcción']) await expect(minutes).toContainText(text);
  await expect(minutes.getByRole('group', { name: 'Lo que queda' })).toContainText('Total repartido$2.845.000');
  await page.screenshot({ path: testInfo.outputPath('reparto-completo-acta.png'), fullPage: true });
  await goTo(page, 'Libro');
  await expect(entryLine(page, 'Diezmo de diezmos').filter({ hasText: '$145.000' })).toContainText('Conciliado');
  await expect(entryLine(page, 'Pastor Samuel Ortiz')).toHaveCount(2);
  await expect(entryLine(page, 'Arriendo').filter({ hasText: '$500.000' })).toContainText('Conciliado');
  await expect(entryLine(page, 'Construcción').filter({ hasText: '$200.000' })).toContainText('Conciliado');

  await goTo(page, 'Conciliar');
  await openWithProposal(page);
  await expect(distribution).toContainText('Sale lleno con el último reparto cerrado.');
  await expect(tithe.getByLabel('Monto de Diezmo de diezmos en Efectivo')).toHaveValue('');
  await expect(group('Arriendo').getByLabel('Monto de Arriendo en Efectivo')).toHaveValue('500.000');
  await expect(group('Construcción').getByLabel('Monto de Construcción en Efectivo')).toHaveValue('200.000');
  await expect(payroll.getByLabel('Monto de Pastor Samuel Ortiz en Nequi del pastor')).toHaveValue('1.000.000');
  await recordInTheBook(page, { kind: 'Diezmo', amount: '309000', member: 'Familia Ríos Prueba' });
  await goTo(page, 'Conciliar');
  await expect(tithe.getByLabel('Monto de Diezmo de diezmos en Efectivo')).toHaveValue('30.000');

  await enterAsNewPastor(page, church);
  await goTo(page, 'Actas');
  await expect(distribution).toContainText('Usted ve el reparto en modo de solo lectura.');
  await expect(tithe).toContainText('Efectivo $30.000');
  await expect(group(/^Nómina/)).toContainText('Efectivo $1.000.000 + Nequi del pastor $1.000.000');
  await expect(distribution.getByRole('textbox')).toHaveCount(0);
  await expect(distribution.getByRole('combobox')).toHaveCount(0);
  await expect(distribution.getByRole('button')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await page.getByRole('region', { name: 'Conciliaciones cerradas' }).getByRole('link', { name: /Ver acta/ }).first().click();
  await expect(minutes).toContainText('Pastor Samuel Ortiz');
});
