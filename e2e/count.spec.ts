import { expect, test } from '@playwright/test';
import { addMember, countEnvelope } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';
import { openRecord, pickFund, save } from './ledger-page';

test('conteo: envelopes, loose cash, transfers and distribution go into the open reconciliation', async ({ page }, testInfo) => {
  // A long journey in one test: on a loaded machine the whole of it does not fit
  // in the default 30 s. Each expect keeps its own 5 s.
  test.slow();
  const church = registerChurch('Conteo', 'Rosa Conteo', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await addMember(page, 'Familia Ríos Prueba');
  await addMember(page, 'Marta Inventada');

  // A transfer recorded before the meeting.
  await page.goto('/libro');
  const form = await openRecord(page, 'Ingreso');
  await form.getByLabel('Monto').pressSequentially('200000');
  await pickFund(form, 'Ofrendas');
  await form.getByRole('radio', { name: 'Transferencia' }).check({ force: true });
  await save(form, 'Ingreso');

  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const transfers = page.getByRole('region', { name: 'Transferencias' });
  await expect(transfers.getByTestId('transfers-total')).toHaveText('$200.000');

  const envelopes = page.getByRole('region', { name: 'Sobres' });
  await countEnvelope(envelopes, 'Familia Ríos Prueba', '120000');
  await countEnvelope(envelopes, 'Marta Inventada', '50000');
  await expect(envelopes.getByTestId('envelopes-total')).toHaveText('$170.000');

  const loose = page.getByRole('region', { name: 'Efectivo suelto' });
  await loose.getByLabel('Monto').pressSequentially('300000');
  await loose.getByRole('button', { name: 'Guardar efectivo suelto' }).click();
  await expect(loose.getByTestId('loose-cash-total')).toHaveText('$300.000');
  // Counted again: it corrects the same amount.
  await loose.getByLabel('Monto').fill('');
  await loose.getByLabel('Monto').pressSequentially('350000');
  await loose.getByRole('button', { name: 'Corregir efectivo suelto' }).click();
  await expect(loose.getByTestId('loose-cash-total')).toHaveText('$350.000');

  const distribution = page.getByRole('region', { name: 'Reparto y gastos' });
  await distribution.getByRole('button', { name: 'Registrar gasto' }).click();
  const expense = page.getByRole('dialog', { name: /^Registrar (movimiento|gasto)$/ });
  await expense.getByLabel('Monto').pressSequentially('80000');
  await pickFund(expense, 'Ofrendas');
  await expense.getByLabel('Ministerio').selectOption({ label: 'Administración' });
  await expense.getByLabel('Concepto').fill('Aseo del templo');
  await save(expense, 'Gasto');
  await expect(distribution.getByRole('listitem').filter({ hasText: 'Aseo del templo' })).toContainText('$80.000');

  // The transfers total is still what was recorded before the meeting.
  await expect(transfers.getByTestId('transfers-total')).toHaveText('$200.000');
  await expect(page.getByRole('heading', { name: '5 movimientos pendientes' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('conteo.png'), fullPage: true });

  // An envelope is corrected in its own screen, which comes back to the meeting.
  await envelopes.getByRole('link', { name: 'Corregir el sobre de Marta Inventada' }).click();
  await expect(page.getByRole('heading', { name: 'Editar movimiento' })).toBeVisible();
  await page.getByLabel('Monto').fill('');
  await page.getByLabel('Monto').pressSequentially('60000');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page).toHaveURL(/\/conciliacion$/);
  await expect(envelopes.getByTestId('envelopes-total')).toHaveText('$180.000');

  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();

  await expect(envelopes).toHaveCount(0);
  const closed = page.getByRole('region', { name: 'Conciliaciones cerradas' });
  // The five counted and the transfer to the Diezmo de diezmos the closing records.
  await expect(closed.getByRole('listitem').first()).toContainText('6 movimientos');
});

test('back in the meeting, the count shows what was counted even if the menu preloaded the screen', async ({ page }, testInfo) => {
  const church = registerChurch('Precarga', 'Rosa Precarga', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await addMember(page, 'Marta Inventada');
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const envelopes = page.getByRole('region', { name: 'Sobres' });
  await countEnvelope(envelopes, 'Marta Inventada', '50000');
  await expect(envelopes.getByTestId('envelopes-total')).toHaveText('$50.000');

  // Next preloads a link of the menu when the pointer or the finger gets near it.
  const preloaded = page.waitForResponse(
    (response) => response.url().includes('/conciliacion?') && response.request().headers()['next-router-prefetch'] === '1',
  );
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Conciliar', exact: true }).hover();
  await preloaded;

  await envelopes.getByRole('link', { name: 'Corregir el sobre de Marta Inventada' }).click();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page).toHaveURL(/\/conciliacion$/);
  await expect(envelopes.getByTestId('envelopes-total')).toHaveText('$50.000');
});
