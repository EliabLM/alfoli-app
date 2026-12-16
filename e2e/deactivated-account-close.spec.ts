import { expect, test, type Page } from '@playwright/test';
import { openRecord, pickAccount, pickFund, save } from './ledger-page';
import { createPayment } from './line-items-page';
import { goTo } from './navigation';
import { addPastorNequi, registerChurch, signInAndAccept } from './own-church';
import { openWithProposal } from './open-reconciliation';

const ACCOUNT = 'Nequi del pastor';
const REFUSAL = `La cuenta «${ACCOUNT}» está desactivada. Reactívela para cambiar este movimiento.`;

const accountRow = (page: Page) => page.getByRole('listitem', { name: ACCOUNT, exact: true });
const distribution = (page: Page) => page.getByRole('region', { name: 'Reparto', exact: true });
const lineAccount = (page: Page) => distribution(page).getByRole('group', { name: 'Arriendo' }).getByLabel('Cuenta de Arriendo');

async function refusedClose(page: Page, tag: string) {
  const church = registerChurch('Cierre rechazado', 'Rosa Cierre', tag);
  await addPastorNequi(church.email);
  await signInAndAccept(page, church);

  await page.goto('/rubros');
  await createPayment(page, 'Arriendo');
  await page.goto('/libro');
  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('200000');
  await pickFund(income, 'Ofrenda');
  await pickAccount(income, 'Efectivo');
  await save(income, 'Ingreso');

  await goTo(page, 'Conciliar');
  await openWithProposal(page);
  await lineAccount(page).selectOption({ label: ACCOUNT });
  await distribution(page).getByRole('group', { name: 'Arriendo' }).getByLabel(`Monto de Arriendo en ${ACCOUNT}`).pressSequentially('50000');
  await expect(distribution(page).getByRole('region', { name: 'Totales' })).toContainText('Guardado');

  await goTo(page, 'Cuentas');
  await accountRow(page).getByRole('button', { name: 'Desactivar' }).click();
  await expect(accountRow(page).getByRole('button', { name: 'Reactivar' })).toBeVisible();

  await goTo(page, 'Conciliar');
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Cerrar conciliación' });
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(dialog.getByRole('alert').filter({ hasText: REFUSAL })).toBeInViewport();
  return { church, dialog, open };
}

async function closeAgain(page: Page, treasurer: string) {
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(distribution(page)).toHaveCount(0);
}

const tagOf = (testInfo: { project: { name: string }; retry: number }) => `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`;

test('a close refused for a deactivated account goes through after changing the account of the line (#318)', async ({ page }, testInfo) => {
  test.slow();
  const { church, dialog } = await refusedClose(page, tagOf(testInfo));
  await page.screenshot({ path: testInfo.outputPath('cierre-rechazado.png') });
  await dialog.getByRole('button', { name: 'Cancelar' }).click();

  await lineAccount(page).selectOption({ label: 'Efectivo' });
  await expect(distribution(page).getByRole('region', { name: 'Totales' })).toContainText('Guardado');

  await closeAgain(page, church.treasurer);
});

test('a close refused for a deactivated account goes through after reactivating it (#318)', async ({ page }, testInfo) => {
  test.slow();
  const { church } = await refusedClose(page, tagOf(testInfo));

  await page.goto('/cuentas');
  await accountRow(page).getByRole('button', { name: 'Reactivar' }).click();
  await expect(accountRow(page).getByRole('button', { name: 'Desactivar' })).toBeVisible();

  await goTo(page, 'Conciliar');
  await closeAgain(page, church.treasurer);
});
