import { expect, test } from '@playwright/test';
import { addMember, countEnvelope, showPart } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { openRecord, pickFund, save } from './ledger-page';
import { goTo } from './navigation';
import { bothThemes, cutAfterSaving } from './offline';
import { registerChurch, signInAndAccept } from './own-church';

/** Issue 135: when the book or the reconciliation cannot be loaded again, no block keeps its old figures. */

const tagOf = (info: { project: { name: string }; retry: number }) => `${info.project.name} ${info.retry} ${Date.now()}`;

test('libro sin conexión: saldos, movimientos y personas vinculadas dicen que no cargaron', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('SinLibro', 'Rosa Sin Libro', tagOf(testInfo));
  await signInAndAccept(page, church);
  await page.goto('/libro');
  const expense = await openRecord(page, 'Gasto');
  await expense.getByLabel('Monto').pressSequentially('30000');
  await expense.getByLabel('Ministerio').selectOption({ label: 'Administración' });
  await expense.getByLabel('Concepto').fill('Arreglo inventado');
  await expense.getByLabel('Pago a una persona vinculada a la tesorería').check();
  await save(expense, 'Gasto');
  const relatedParty = page.getByRole('region', { name: 'Pagos a personas vinculadas' });
  await expect(relatedParty).toContainText('$30.000');

  const restore = await cutAfterSaving(page);
  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('100000');
  await pickFund(income, 'Ofrenda');
  await income.getByLabel('Concepto').fill('Ofrenda inventada');
  await save(income, 'Ingreso');

  const main = page.getByRole('main');
  for (const what of ['los saldos', 'los movimientos', 'los pagos a personas vinculadas']) {
    await expect(main.getByText(`No pudimos cargar ${what}`)).toBeVisible();
  }
  await expect(main.getByRole('button', { name: 'Intentar de nuevo' })).toHaveCount(3);
  // The Design's book says it too: nobody records it twice.
  await expect(main.getByText('Lo que ya registró está guardado.')).toBeVisible();
  // Not one figure of before the save.
  await expect(main.getByText(/\$\d/)).toHaveCount(0);
  await expect(main.getByText('Arreglo inventado')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await bothThemes(page, (file) => testInfo.outputPath(file), 'no-cargo-libro');

  // Still without a connection, it keeps saying so.
  await main.getByRole('button', { name: 'Intentar de nuevo' }).first().click();
  await expect(main.getByText('No pudimos cargar los movimientos')).toBeVisible();
  await expect(main.getByText(/\$\d/)).toHaveCount(0);

  await restore();
  await main.getByRole('button', { name: 'Intentar de nuevo' }).first().click();
  await expect(main.getByText('Ofrenda inventada').filter({ visible: true })).toBeVisible();
  await expect(main.getByText(/No pudimos cargar/)).toHaveCount(0);
  await expect(relatedParty).toContainText('$30.000');
});

test('conciliación sin conexión: cada bloque dice que no cargó y no se puede cerrar con cifras viejas', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('SinConciliar', 'Rosa Sin Cifras', tagOf(testInfo));
  await signInAndAccept(page, church);
  await addMember(page, 'Familia Ríos Prueba');
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const envelopes = page.getByRole('region', { name: 'Sobres' });
  await countEnvelope(envelopes, 'Familia Ríos Prueba', '120000');

  const open = page.getByRole('region', { name: /conciliación abierta/i });
  const block = (name: string) => open.getByRole('region', { name, exact: true });
  const offerings = block('Ofrendas en efectivo');
  const money = block('Plata real');
  await showPart(page, 'Ofrendas');
  const restore = await cutAfterSaving(page);
  await offerings.getByLabel('Monto').pressSequentially('40000');
  await offerings.getByRole('button', { name: 'Guardar ofrenda' }).click();

  // On a phone, each part of the count says it in its own tab.
  const blocks = [
    ['Ofrendas en efectivo', 'las ofrendas en efectivo', 'Ofrendas'],
    ['Transferencias', 'las transferencias', 'Transferencias'],
    ['Resumen de la quincena', 'el resumen', 'Resumen'],
    ['Gastos sueltos', 'los gastos'],
    ['Reparto', 'el reparto'],
    ['Plata real', 'la plata real', 'Plata real'],
  ] as const;
  for (const [name, what, tab] of blocks) {
    if (tab) await showPart(page, tab);
    await expect(block(name).getByText(`No pudimos cargar ${what}`)).toBeVisible();
    await expect(block(name).getByRole('button', { name: 'Intentar de nuevo' })).toBeVisible();
  }
  await expect(open.getByText('No pudimos cargar los movimientos pendientes')).toBeVisible();
  await expect(open.getByText('No pudimos cargar las cifras del cierre')).toBeVisible();
  await expect(open.getByText(/\$\d/)).toHaveCount(0);
  await expect(open.getByText(/movimientos? pendientes?$/).filter({ hasText: /\d/ })).toHaveCount(0);
  await expect(open.getByTestId('difference')).toHaveCount(0);
  // Closing cannot be undone: not with figures of before.
  await expect(open.getByRole('button', { name: 'Cerrar conciliación' })).toBeHidden();
  // Each offering is a new one: with the list unknown, it is not offered again.
  await showPart(page, 'Ofrendas');
  await expect(offerings.getByRole('button', { name: 'Guardar ofrenda' })).toBeHidden();
  // What does not depend on the figures can still be written.
  await showPart(page, 'Plata real');
  await expect(money.getByRole('group', { name: 'Efectivo' }).getByRole('button', { name: 'Guardar' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await money.scrollIntoViewIfNeeded();
  await bothThemes(page, (file) => testInfo.outputPath(file), 'no-cargo-conciliacion');

  await restore();
  await money.getByRole('button', { name: 'Intentar de nuevo' }).click();
  await expect(open.getByText(/No pudimos cargar/)).toHaveCount(0);
  await expect(money.getByRole('group', { name: 'Efectivo' }).getByTestId('book-balance')).toHaveText('$160.000');
  await showPart(page, 'Ofrendas');
  await expect(offerings.getByTestId('loose-cash-total')).toHaveText('$40.000');
  // The distribution comes back with the proposal of what was counted.
  await expect(block('Reparto').getByLabel('Monto de Diezmo de diezmos en Efectivo')).toHaveValue('12.000');
  await expect(open.getByRole('heading', { name: '2 movimientos pendientes' })).toBeVisible();
  await expect(open.getByRole('button', { name: 'Cerrar conciliación' })).toBeVisible();
});

test('saldos iniciales sin conexión: el total dice que no cargó y lo escrito sigue guardado', async ({ page }, testInfo) => {
  const church = registerChurch('SinSaldos', 'Rosa Sin Saldos', tagOf(testInfo));
  await signInAndAccept(page, church);
  await page.goto('/conciliacion');
  await page.getByRole('button', { name: 'Cargar saldos iniciales' }).click();
  const balances = page.getByRole('region', { name: 'Saldos iniciales' });
  const cash = balances.getByRole('group', { name: 'General', exact: true }).getByLabel('Efectivo');
  await cash.pressSequentially('500000');

  const restore = await cutAfterSaving(page);
  await balances.getByRole('button', { name: 'Guardar saldos iniciales' }).click();
  await expect(balances.getByText('No pudimos cargar los saldos iniciales')).toBeVisible();
  await expect(balances.getByTestId('opening-total')).toHaveCount(0);
  // It was saved: it does not say that there are changes without saving.
  await expect(balances.getByRole('status')).toHaveText('Guardado');
  await expect(cash).toHaveValue('500.000');

  await restore();
  await balances.getByRole('button', { name: 'Intentar de nuevo' }).click();
  await expect(balances.getByTestId('opening-total')).toHaveText('$500.000');
  await expect(balances.getByText('No pudimos cargar los saldos iniciales')).toHaveCount(0);
});
