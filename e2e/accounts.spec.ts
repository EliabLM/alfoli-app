import { expect, test, type Page } from '@playwright/test';
import { addMember, showPart } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { accountBalances, openAccountTransfer, openRecord, pickAccount, pickFund, save } from './ledger-page';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

/**
 * The catalog of accounts (spec 155, issue 160): the treasurer creates «Nequi
 * del pastor», counts a tithe that arrived there, moves money to it and notes
 * the real money of the three accounts with no difference.
 */

async function recordOffering(page: Page, amount: string, account: string) {
  const form = await openRecord(page, 'Ingreso');
  await form.getByLabel('Monto').pressSequentially(amount);
  await pickFund(form, 'Ofrendas');
  await pickAccount(form, account);
  await save(form, 'Ingreso');
}

async function openAccounts(page: Page) {
  await goTo(page, 'Cuentas');
  await expect(page.getByRole('heading', { level: 1, name: 'Cuentas' })).toBeVisible();
}

async function createAccount(page: Page, name: string) {
  await page.getByLabel('Nombre de la cuenta nueva').fill(name);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
}

/** A row of the catalog. */
const row = (page: Page, name: string) => page.getByRole('listitem', { name, exact: true });
const said = (page: Page, text: string) => expect(page.getByRole('status').filter({ hasText: text })).toBeVisible();

test('cuentas: a new Nequi gets a tithe and a transfer, and the real money of the three accounts squares', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Catálogo', 'Rosa Catálogo', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await addMember(page, 'Marta Inventada');
  await page.goto('/libro');
  await recordOffering(page, '100000', 'Efectivo');
  await recordOffering(page, '300000', 'Nequi del tesorero');

  await openAccounts(page);
  await expect(row(page, 'Efectivo')).toContainText('Fija');
  await expect(row(page, 'Efectivo').getByRole('button')).toHaveCount(0);
  await createAccount(page, 'Nequi del pastor');
  await said(page, 'Se creó «Nequi del pastor». Ya puede elegirla al registrar.');
  await expect(row(page, 'Nequi del pastor')).toContainText('$0');
  await createAccount(page, 'néqui del PASTOR');
  await expect(page.getByText('Ya hay una cuenta «Nequi del pastor». Use otro nombre.')).toBeVisible();

  // A tithe by transfer that arrived in the new account, counted at the meeting.
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  await showPart(page, 'Transferencias');
  const transfers = page.getByRole('region', { name: 'Transferencias' });
  await transfers.getByLabel('Miembro que diezma').fill('Marta');
  await transfers.getByLabel('Miembro que diezma').press('Enter');
  // The member is chosen once the amount has the focus.
  await expect(transfers.getByLabel('Monto')).toBeFocused();
  await transfers.getByLabel('Monto').pressSequentially('80000');
  const arrivedAt = transfers.getByRole('radiogroup', { name: 'Cuenta a la que llegó' });
  // On a phone the bottom bar may cover it, and the forced click of the hidden radio would land there.
  await arrivedAt.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await pickAccount(arrivedAt, 'Nequi del pastor');
  await transfers.getByRole('button', { name: 'Guardar transferencia' }).click();
  await expect(transfers.getByRole('listitem').filter({ hasText: 'Llegó a Nequi del pastor' })).toBeVisible();

  // Money from the treasurer's Nequi to the pastor's.
  await goTo(page, 'Libro');
  const transfer = await openAccountTransfer(page);
  await transfer.getByLabel('Monto').pressSequentially('200000');
  await transfer.getByLabel('Fondo').selectOption({ label: 'Ofrendas' });
  await pickAccount(transfer.getByRole('radiogroup', { name: 'Cuenta de origen' }), 'Nequi del tesorero');
  await pickAccount(transfer.getByRole('radiogroup', { name: 'Cuenta de destino' }), 'Nequi del pastor');
  await transfer.getByRole('button', { name: 'Registrar traslado entre cuentas' }).click();
  await expect(transfer).toHaveCount(0);
  await expect((await accountBalances(page)).getByRole('listitem')).toHaveText(['Efectivo$100.000', 'Nequi del tesorero$100.000', 'Nequi del pastor$280.000']);

  // An account with money is not deactivated: the app says why and leads to the transfer.
  await openAccounts(page);
  await row(page, 'Nequi del pastor').getByRole('button', { name: 'Desactivar' }).click();
  const why = row(page, 'Nequi del pastor').getByRole('alert');
  await expect(why).toContainText('No se puede desactivar: tiene $280.000. Trasládelo primero a otra cuenta.');
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('desactivar-con-saldo.png'), fullPage: true });
  await why.getByRole('link', { name: 'Trasladar entre cuentas' }).click();
  const moveOut = page.getByRole('dialog', { name: 'Trasladar entre cuentas' });
  await expect(moveOut.getByRole('radiogroup', { name: 'Cuenta de origen' }).getByRole('radio', { name: /^Nequi del pastor/ })).toBeChecked();
  await expect(page).toHaveURL(/\/libro$/);
  await page.keyboard.press('Escape');
  await expect(moveOut).toHaveCount(0);

  // The real money of the three accounts, with no difference.
  await goTo(page, 'Conciliar');
  await showPart(page, 'Plata real');
  const money = page.getByRole('region', { name: 'Plata real' });
  for (const [name, field, amount] of [
    ['Efectivo', 'Efectivo que tienen los pastores', '100000'],
    ['Nequi del tesorero', 'Saldo de Nequi del tesorero', '100000'],
    ['Nequi del pastor', 'Saldo de Nequi del pastor', '280000'],
  ]) {
    const group = money.getByRole('group', { name });
    await group.getByLabel(field).pressSequentially(amount);
    await group.getByRole('button', { name: 'Guardar' }).click();
    await expect(group.getByTestId('difference')).toHaveText('Cuadra');
  }
  await expect(money).toContainText('3 cuentas · 3 cuadran');
});

test('cuentas: renaming, deactivating at zero and reactivating, in both themes', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Renombrar', 'Rosa Renombrar', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await openAccounts(page);
  await createAccount(page, 'Cuenta de ahorro');
  await said(page, 'Se creó «Cuenta de ahorro».');

  await row(page, 'Cuenta de ahorro').getByRole('button', { name: 'Renombrar' }).click();
  await page.getByLabel('Nuevo nombre').fill('Cuenta de ahorros');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await said(page, 'Se cambió el nombre a «Cuenta de ahorros».');

  await row(page, 'Cuenta de ahorros').getByRole('button', { name: 'Desactivar' }).click();
  await said(page, 'Se desactivó «Cuenta de ahorros». Ya no aparece al registrar.');
  const off = page.getByRole('region', { name: 'Desactivadas' });
  await expect(off.getByRole('listitem', { name: 'Cuenta de ahorros' })).toBeVisible();
  await createAccount(page, 'cuenta de ahorros');
  await expect(page.getByText('Ya hay una cuenta desactivada «Cuenta de ahorros». Reactívela en vez de crear otra.')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('cuentas-claro.png'), fullPage: true });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.screenshot({ path: testInfo.outputPath('cuentas-oscuro.png'), fullPage: true });

  // A deactivated account is not offered for a new movement.
  await page.goto('/libro');
  const income = await openRecord(page, 'Ingreso');
  await expect(income.getByRole('radio', { name: /^Nequi del tesorero/ })).toHaveCount(1);
  await expect(income.getByRole('radio', { name: /^Cuenta de ahorros/ })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await openAccounts(page);
  await row(page, 'Cuenta de ahorros').getByRole('button', { name: 'Reactivar' }).click();
  await said(page, 'Se reactivó «Cuenta de ahorros».');
  await expect(off).toHaveCount(0);

  await goTo(page, 'Bitácora');
  await expect(page.getByRole('main')).toContainText(/reactivó una cuenta/i);
});
