import { expect, test, type Page } from '@playwright/test';
import { showPart } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { openRecord, pickAccount, pickFund, save } from './ledger-page';
import { goTo } from './navigation';
import { addPastorNequi, registerChurch, signInAndAccept } from './own-church';

async function recordOffering(page: Page, amount: string, account: 'Efectivo' | 'Nequi del tesorero' | 'Nequi del pastor') {
  const form = await openRecord(page, 'Ingreso');
  await form.getByLabel('Monto').pressSequentially(amount);
  await pickFund(form, 'Ofrendas');
  await pickAccount(form, account);
  await save(form, 'Ingreso');
}

test('plata real: the difference of each account shows, and it closes with a difference and its note', async ({ page }, testInfo) => {
  const church = registerChurch('Plata Real', 'Rosa Plata', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await addPastorNequi(church.email);
  await signInAndAccept(page, church);
  await page.goto('/libro');
  await recordOffering(page, '500000', 'Efectivo');
  await recordOffering(page, '200000', 'Nequi del tesorero');
  await recordOffering(page, '70000', 'Nequi del pastor');

  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  await showPart(page, 'Plata real');
  const money = page.getByRole('region', { name: 'Plata real' });
  const cash = money.getByRole('group', { name: 'Efectivo' });
  const nequi = money.getByRole('group', { name: 'Nequi del tesorero' });
  const pastorNequi = money.getByRole('group', { name: 'Nequi del pastor' });
  await expect(cash.getByTestId('book-balance')).toHaveText('$500.000');
  await expect(nequi.getByTestId('book-balance')).toHaveText('$200.000');
  await expect(pastorNequi.getByTestId('book-balance')).toHaveText('$70.000');
  await expect(cash.getByTestId('difference')).toHaveText('Sin anotar');
  await expect(money).toContainText('3 cuentas · 0 cuadran · 3 sin anotar');

  await cash.getByLabel('Efectivo que tienen los pastores').pressSequentially('480000');
  await cash.getByRole('button', { name: 'Guardar' }).click();
  await expect(cash.getByTestId('difference')).toHaveText('Falta $20.000');
  await cash.getByLabel('Nota de la diferencia').fill('Falta un recibo del aseo');
  await cash.getByRole('button', { name: 'Guardar' }).click();
  await expect(cash.getByRole('status')).toHaveText('Guardado');

  // An account can be empty: zero is real money too.
  await nequi.getByLabel('Saldo de Nequi del tesorero').pressSequentially('0');
  await nequi.getByRole('button', { name: 'Guardar' }).click();
  await expect(nequi.getByTestId('difference')).toHaveText('Falta $200.000');
  await nequi.getByLabel('Saldo de Nequi del tesorero').fill('');
  await nequi.getByLabel('Saldo de Nequi del tesorero').pressSequentially('205000');
  await nequi.getByRole('button', { name: 'Guardar' }).click();
  await expect(nequi.getByTestId('difference')).toHaveText('Sobra $5.000');
  await pastorNequi.getByLabel('Saldo de Nequi del pastor').pressSequentially('70000');
  await pastorNequi.getByRole('button', { name: 'Guardar' }).click();
  await expect(pastorNequi.getByTestId('difference')).toHaveText('Cuadra');
  await expect(money).toContainText('3 cuentas · 1 cuadra · 2 con diferencia');

  // What was noted is still there on coming back.
  await page.reload();
  await showPart(page, 'Plata real');
  await expect(cash.getByLabel('Efectivo que tienen los pastores')).toHaveValue('480.000');
  await expect(cash.getByLabel('Nota de la diferencia')).toHaveValue('Falta un recibo del aseo');
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('plata-real.png'), fullPage: true });

  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Cerrar conciliación' });
  await expect(dialog).toContainText('Efectivo: falta $20.000');
  await expect(dialog).toContainText('Nequi del tesorero: sobra $5.000');
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();

  await expect(money).toHaveCount(0);
  const minutes = page.getByRole('region', { name: 'Conciliaciones cerradas' }).getByRole('listitem').first();
  await expect(minutes).toContainText('Falta $20.000');
  await expect(minutes).toContainText('Falta un recibo del aseo');
  await expect(minutes).toContainText('Sobra $5.000');
  await expect(minutes).toContainText('Nequi del pastor');
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('cerrada.png'), fullPage: true });

  await minutes.getByRole('link', { name: /ver acta/i }).click();
  const real = page.getByRole('region', { name: 'Plata real y diferencias' });
  await expect(real.getByRole('group', { name: 'Nequi del pastor' })).toContainText('Cuadra');
  await expect(real.getByRole('group', { name: 'Nequi del tesorero' })).toContainText('Sobra $5.000');
  await expect(page.getByRole('region', { name: 'Totales por cuenta' })).toContainText('Nequi del pastor');
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('acta-cuentas.png'), fullPage: true });
});
