import { expect, test, type Page } from '@playwright/test';
import { latestClosed } from './closed-list';
import { addMember, showPart } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { entryLine, isPhone, openRecord, recordIncome, recordInTheBook, save } from './ledger-page';
import { goTo } from './navigation';
import { bothThemes } from './offline';
import { attemptTag, registerChurch, signInAndAccept } from './own-church';
import { openWithProposal } from './open-reconciliation';

const book = (page: Page) => page.getByRole('region', { name: 'Lo que trae el libro' });
const group = (page: Page, name: string) => book(page).getByRole('listitem').filter({ hasText: new RegExp(`^${name}`) });

test('la reunión completa: lo registrado en el Libro se cuenta, se reparte y queda en el acta (issue 335)', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const church = registerChurch('Reunión', 'Rosa Reunión', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await addMember(page, 'Familia Ríos Prueba');
  await addMember(page, 'Marta Inventada');

  await recordInTheBook(
    page,
    { kind: 'Diezmo', amount: '120000', member: 'Familia Ríos Prueba' },
    { kind: 'Diezmo', amount: '50000' },
    { kind: 'Diezmo', amount: '80000', member: 'Marta Inventada', account: 'Nequi del tesorero' },
    { kind: 'Ofrenda', amount: '350000' },
    { kind: 'Ofrenda', amount: '200000', account: 'Nequi del tesorero' },
  );
  const expense = await openRecord(page, 'Gasto');
  await expense.getByLabel('Monto').pressSequentially('70000');
  await expense.getByLabel('Ministerio').selectOption({ label: 'Administración' });
  await expense.getByLabel('Concepto').fill('Aseo del templo');
  await save(expense, 'Gasto');
  await expect(entryLine(page, 'Aseo del templo')).toBeVisible();

  await goTo(page, 'Conciliar');
  await openWithProposal(page);
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await expect(page.getByRole('navigation', { name: 'Pasos' }).getByRole('link')).toHaveText([
    '1 Libro',
    '2 Efectivo contado',
    '3 Plata real',
    '4 Reparto',
    '5 Cerrar',
  ]);
  if (isPhone(page)) {
    await expect(page.getByRole('tablist', { name: 'Partes del conteo' }).getByRole('tab')).toHaveText(['Efectivo contado', 'Plata real', 'Resumen']);
  }
  await expect(open.getByLabel('Miembro que diezma')).toHaveCount(0);
  await expect(open.getByRole('button', { name: /^(Registrar|Guardar) (gasto|sobre|ofrenda|transferencia|ingreso)$/ })).toHaveCount(0);

  await expect(group(page, 'Diezmos en efectivo')).toContainText(/2 movimientos.*\$170\.000/);
  await expect(group(page, 'Diezmos en transferencia')).toContainText(/1 movimiento.*\$80\.000/);
  await expect(group(page, 'Diezmo total')).toContainText(/3 movimientos.*\$250\.000/);
  await expect(group(page, 'Ofrenda total')).toContainText(/2 movimientos.*\$550\.000/);
  await expect(group(page, 'Gastos')).toContainText(/1 movimiento.*−\$70\.000/);

  await showPart(page, 'Efectivo contado');
  const counted = page.getByRole('region', { name: 'Efectivo contado' });
  await counted.getByLabel('Billetes contados').pressSequentially('520000');
  await counted.getByRole('button', { name: 'Guardar efectivo contado' }).click();
  await expect(counted.getByTestId('counted-cash-status')).toHaveText('Cuadra');

  await showPart(page, 'Plata real');
  const money = page.getByRole('region', { name: 'Plata real' });
  const cash = money.getByRole('group', { name: 'Efectivo' });
  await cash.getByLabel('Efectivo que tienen los pastores').pressSequentially('445000');
  await cash.getByLabel('Nota de la diferencia').fill('Falta un recibo inventado');
  await cash.getByRole('button', { name: 'Guardar' }).click();
  await expect(cash.getByTestId('difference')).toHaveText('Falta $5.000');
  const nequi = money.getByRole('group', { name: 'Nequi del tesorero' });
  await nequi.getByLabel('Saldo de Nequi del tesorero').pressSequentially('280000');
  await nequi.getByRole('button', { name: 'Guardar' }).click();
  await expect(nequi.getByTestId('difference')).toHaveText('Cuadra');

  await showPart(page, 'Resumen');
  const summary = page.getByRole('region', { name: 'Resumen de la quincena' });
  await expect(summary.getByTestId('summary-tithes')).toHaveText('$250.000');
  await expect(summary.getByTestId('summary-offerings')).toHaveText('$550.000');
  await expect(summary.getByTestId('summary-total')).toHaveText('$800.000');

  const distribution = page.getByRole('region', { name: 'Reparto', exact: true });
  await expect(distribution.getByLabel('Monto de Diezmo de diezmos en Efectivo')).toHaveValue('25.000');
  const payroll = distribution.getByRole('group', { name: /^Nómina/ });
  await payroll.getByLabel('Concepto de Nómina').fill('Pastor Samuel Ortiz');
  await payroll.getByLabel('Monto de Pastor Samuel Ortiz en Efectivo').pressSequentially('100000');
  await expect(distribution.getByTestId('distributed')).toHaveText('$125.000');
  await expect(distribution.getByRole('status').filter({ hasText: 'Guardado' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('reunion-completa.png'), fullPage: true });

  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(open).toHaveCount(0);

  await latestClosed(page).getByRole('link', { name: /^Ver acta/ }).click();
  const block = (name: string) => page.getByRole('region', { name, exact: true });
  await expect(block('Diezmos').getByTestId('block-head')).toContainText('$250.000');
  await expect(block('Ofrendas').getByTestId('block-head')).toContainText('$550.000');
  await expect(block('Reparto')).toContainText('Pastor Samuel Ortiz');
  await expect(block('Otros gastos')).toContainText('Aseo del templo');
  await expect(block('Control').getByRole('group', { name: 'Efectivo contado' })).toContainText('Cuadra');
  const control = block('Control').getByRole('group', { name: 'Efectivo', exact: true });
  await expect(control).toContainText('Falta $5.000');
  await expect(control).toContainText('Nota: Falta un recibo inventado');
  await expectNoSidewaysScroll(page);
  await bothThemes(page, (file) => testInfo.outputPath(file), 'reunion-acta');
});

test('al volver del Libro la conciliación trae lo registrado, aunque el menú la haya precargado antes', async ({ page }, testInfo) => {
  const church = registerChurch('Precarga', 'Rosa Precarga', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await goTo(page, 'Conciliar');
  await openWithProposal(page);
  await expect(group(page, 'Diezmo total')).toContainText(/0 movimientos.*\$0/);

  await goTo(page, 'Libro');
  await expect(page.getByRole('heading', { name: 'Libro', exact: true })).toBeVisible();
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Conciliar', exact: true }).hover();
  await page.waitForLoadState('networkidle');
  await recordIncome(page, { kind: 'Diezmo', amount: '50000' });

  await goTo(page, 'Conciliar');
  await expect(group(page, 'Diezmo total')).toContainText(/1 movimiento.*\$50\.000/);
});
