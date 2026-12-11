import { expect, test } from '@playwright/test';
import { showPart } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

test('saldos iniciales: se cargan por fondo y cuenta, se anota la diferencia y quedan cerrados', async ({ page }, testInfo) => {
  const church = registerChurch('Arranque', 'Marta Arranque', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await page.goto('/conciliacion');
  await page.getByRole('button', { name: 'Cargar saldos iniciales' }).click();

  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await expect(open.getByRole('heading', { name: 'Saldos iniciales', level: 2 })).toBeVisible();
  const balances = open.getByRole('region', { name: 'Saldos iniciales' });
  await expect(balances).toContainText('Solo en la primera conciliación. Lo que quedó en cada fondo, en cada cuenta, al terminar la última reunión en papel.');
  // Tithes and offerings are in the fund General (issue 162).
  const general = balances.getByRole('group', { name: 'General', exact: true });
  await general.getByLabel('Efectivo').pressSequentially('500000');
  await general.getByLabel('Nequi del tesorero').pressSequentially('200000');
  await expect(balances.getByText('Hay cambios sin guardar')).toBeVisible();
  await balances.getByRole('button', { name: 'Guardar saldos iniciales' }).click();
  await expect(balances.getByRole('status')).toHaveText('Guardado');
  await expect(balances.getByTestId('opening-total')).toHaveText('$700.000');
  await expect(general.getByTestId('fund-total')).toHaveText('$700.000');

  // Without the real money there is nothing to compare with: it is not closed yet.
  const dialog = page.getByRole('alertdialog', { name: 'Cerrar conciliación' });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await expect(dialog).toContainText('anote la plata real');
  await expect(dialog.getByRole('button', { name: 'Cerrar', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();

  await showPart(page, 'Plata real');
  const money = open.getByRole('region', { name: 'Plata real' });
  const cash = money.getByRole('group', { name: 'Efectivo' });
  const transfer = money.getByRole('group', { name: 'Nequi del tesorero' });
  await expect(cash.getByTestId('book-balance')).toHaveText('$500.000');
  await cash.getByLabel('Efectivo que tienen los pastores').pressSequentially('480000');
  await cash.getByLabel('Nota de la diferencia').fill('Faltan dos billetes');
  await cash.getByRole('button', { name: 'Guardar' }).click();
  await expect(cash.getByTestId('difference')).toHaveText('Falta $20.000');
  await transfer.getByLabel('Saldo de Nequi del tesorero').pressSequentially('200000');
  await transfer.getByRole('button', { name: 'Guardar' }).click();
  await expect(transfer.getByTestId('difference')).toHaveText('Cuadra');

  // What was saved is still there on coming back, and it can be corrected until it closes.
  await page.reload();
  await expect(general.getByLabel('Efectivo')).toHaveValue('500.000');
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('saldos-abiertos.png'), fullPage: true });

  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await expect(dialog).toContainText('Efectivo: falta $20.000');
  await expect(dialog).toContainText('Los 2 movimientos pendientes quedan conciliados: ya no se editan ni se borran, solo se anulan.');
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();

  const first = page.getByRole('region', { name: 'Conciliaciones cerradas' }).getByRole('listitem').first();
  await expect(first.getByRole('heading', { name: 'Saldos iniciales' })).toBeVisible();
  await expect(first).toContainText('Faltan dos billetes');
  await expect(page.getByRole('button', { name: 'Cargar saldos iniciales' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Guardar saldos iniciales' })).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  await first.getByRole('link', { name: /ver acta/i }).click();
  await expect(page.getByRole('heading', { name: 'Acta de apertura', level: 1 })).toBeVisible();
  await expect(page.getByRole('main').getByText(/^Saldos iniciales · \d{1,2}-[a-z]{3}-\d{4}$/)).toBeVisible();
  await expect(page.getByRole('main').getByText('Apertura', { exact: true })).toBeVisible();
  const loadedBalances = page.getByRole('region', { name: 'Saldos iniciales' });
  await expect(loadedBalances.getByTestId('block-head')).toContainText('2 cuentas');
  await expect(loadedBalances.getByTestId('block-head')).toContainText('$700.000');
  await expect(loadedBalances.getByRole('listitem').filter({ hasText: 'Efectivo' })).toContainText('Falta $20.000');
  await expect(loadedBalances.getByRole('listitem').filter({ hasText: 'Efectivo' })).toContainText('Faltan dos billetes');
  await expect(loadedBalances.getByRole('listitem').filter({ hasText: 'Nequi del tesorero' })).toContainText('$200.000');
  await expect(loadedBalances).toContainText('Lo que había en cada cuenta al empezar a usar Alfolí. Entra al fondo General.');
  // There was no count: no summary, no distribution and no control.
  for (const name of ['Resumen de la quincena', 'Reparto', 'Control']) {
    await expect(page.getByRole('region', { name })).toHaveCount(0);
  }
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('acta-saldos.png'), fullPage: true });

  // In the book they are reconciled: nothing to edit, only to reverse.
  await goTo(page, 'Libro');
  await expect(page.getByText('Última conciliación: saldos iniciales')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Editar Saldo inicial' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Anular Saldo inicial' }).filter({ visible: true })).toHaveCount(2);
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('libro.png'), fullPage: true });

  // The log calls it by what it holds, not by a fortnight a real reconciliation will have (issue #74).
  await goTo(page, 'Bitácora');
  for (const sentence of ['abrió una conciliación', 'anotó la plata real', 'cerró una conciliación']) {
    const lines = page.getByRole('main').getByRole('listitem').or(page.getByRole('row')).filter({ hasText: new RegExp(sentence, 'i') });
    await expect(lines.filter({ visible: true }).first()).toContainText('Saldos iniciales');
    await expect(lines.filter({ hasText: 'Quincena del' })).toHaveCount(0);
  }
  await page.screenshot({ path: testInfo.outputPath('bitacora-saldos.png'), fullPage: true });

  // What changed says the date of the balances, not a fortnight (issue #76).
  const opened = page
    .getByRole('main')
    .getByRole('listitem')
    .or(page.getByRole('row'))
    .filter({ hasText: /abrió una conciliación/i })
    .filter({ visible: true });
  if (testInfo.project.name === 'celular') await opened.getByRole('link').click();
  else await opened.getByRole('button', { name: 'Ver cómo quedó' }).click();
  await expect(page.getByText('Fecha de los saldos').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText('Quincena', { exact: true }).filter({ visible: true })).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('bitacora-detalle.png'), fullPage: true });
});
