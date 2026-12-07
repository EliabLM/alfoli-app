import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll } from './layout';
import { openRecord, pickFund, save } from './ledger-page';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

async function recordOffering(page: Page, amount: string, channel: 'Efectivo' | 'Transferencia') {
  const form = await openRecord(page, 'Ingreso');
  await form.getByLabel('Monto').pressSequentially(amount);
  await pickFund(form, 'Ofrendas');
  await form.getByRole('radio', { name: channel }).check({ force: true });
  await save(form, 'Ingreso');
}

test('plata real: the difference of each channel shows, and it closes with a difference and its note', async ({ page }, testInfo) => {
  const church = registerChurch('Plata Real', 'Rosa Plata', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await page.goto('/libro');
  await recordOffering(page, '500000', 'Efectivo');
  await recordOffering(page, '200000', 'Transferencia');

  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const money = page.getByRole('region', { name: 'Plata real' });
  const cash = money.getByRole('group', { name: 'Efectivo' });
  const transfer = money.getByRole('group', { name: 'Transferencia' });
  await expect(cash.getByTestId('book-balance')).toHaveText('$500.000');
  await expect(transfer.getByTestId('book-balance')).toHaveText('$200.000');
  await expect(cash.getByTestId('difference')).toHaveText('Sin anotar');

  await cash.getByLabel('Efectivo que tienen los pastores').pressSequentially('480000');
  await cash.getByRole('button', { name: 'Guardar efectivo real' }).click();
  await expect(cash.getByTestId('difference')).toHaveText('Falta $20.000');
  await cash.getByLabel('Nota de la diferencia').fill('Falta un recibo del aseo');
  await cash.getByRole('button', { name: 'Guardar efectivo real' }).click();
  await expect(cash.getByRole('status')).toHaveText('Guardado');

  // The channel can be empty: zero is real money too.
  await transfer.getByLabel('Saldo de la cuenta digital').pressSequentially('0');
  await transfer.getByRole('button', { name: 'Guardar saldo de la cuenta' }).click();
  await expect(transfer.getByTestId('difference')).toHaveText('Falta $200.000');
  await transfer.getByLabel('Saldo de la cuenta digital').fill('');
  await transfer.getByLabel('Saldo de la cuenta digital').pressSequentially('205000');
  await transfer.getByRole('button', { name: 'Guardar saldo de la cuenta' }).click();
  await expect(transfer.getByTestId('difference')).toHaveText('Sobra $5.000');

  // What was noted is still there on coming back.
  await page.reload();
  await expect(cash.getByLabel('Efectivo que tienen los pastores')).toHaveValue('480.000');
  await expect(cash.getByLabel('Nota de la diferencia')).toHaveValue('Falta un recibo del aseo');
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('plata-real.png'), fullPage: true });

  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Cerrar conciliación' });
  await expect(dialog).toContainText('Efectivo: falta $20.000');
  await expect(dialog).toContainText('Transferencia: sobra $5.000');
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();

  await expect(money).toHaveCount(0);
  const minutes = page.getByRole('region', { name: 'Conciliaciones cerradas' }).getByRole('listitem').first();
  await expect(minutes).toContainText('Falta $20.000');
  await expect(minutes).toContainText('Falta un recibo del aseo');
  await expect(minutes).toContainText('Sobra $5.000');
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('cerrada.png'), fullPage: true });
});
