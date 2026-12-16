import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { showPart } from './count-page';
import { entryLine, openAccountTransfer, openRecord, pickFund, save } from './ledger-page';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';
import { openWithProposal } from './open-reconciliation';

const TOO_LONG = 'x'.repeat(201);
const REFUSAL = 'El concepto debe tener como máximo 200 caracteres.';
const NEQUI = /^Nequi del tesorero/;

async function choose(scope: Locator, name: string | RegExp) {
  const radio = scope.getByRole('radio', { name, exact: true });
  await radio.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await radio.check({ force: true });
}

const chosen = (scope: Locator, name: string | RegExp) => expect(scope.getByRole('radio', { name, exact: true })).toBeChecked();

async function enter(page: Page, testInfo: TestInfo) {
  const church = registerChurch('Radios', 'Rosa Radios', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
}

test('a refused entry keeps its fund and its account, and is saved with them (#147)', async ({ page }, testInfo) => {
  await enter(page, testInfo);
  await page.goto('/libro');
  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('20000');
  await pickFund(income, 'Ofrenda');
  await choose(income, NEQUI);
  await income.getByLabel('Concepto').fill(TOO_LONG);
  await income.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(income.getByRole('alert')).toHaveText(REFUSAL);
  await chosen(income, 'Ofrenda');
  await chosen(income, NEQUI);

  await income.getByLabel('Concepto').fill('Ofrenda de prueba');
  await save(income, 'Ingreso');
  await expect(entryLine(page, 'Ofrenda de prueba')).toContainText('Nequi del tesorero');
});

test('a refused transfer between accounts keeps its accounts (#147)', async ({ page }, testInfo) => {
  await enter(page, testInfo);
  await page.goto('/libro');
  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('20000');
  await pickFund(income, 'Ofrenda');
  await save(income, 'Ingreso');

  const accounts = await openAccountTransfer(page);
  const origin = accounts.getByRole('radiogroup', { name: 'Cuenta de origen' });
  const destination = accounts.getByRole('radiogroup', { name: 'Cuenta de destino' });
  await accounts.getByLabel('Monto').pressSequentially('1000');
  await choose(origin, /^Efectivo/);
  await choose(destination, NEQUI);
  await accounts.getByLabel('Concepto (opcional)').fill(TOO_LONG);
  await accounts.getByRole('button', { name: 'Registrar traslado entre cuentas' }).click();
  await expect(accounts.getByRole('alert')).toContainText(REFUSAL);
  await chosen(origin, /^Efectivo/);
  await chosen(destination, NEQUI);
});

test('a refused transfer of the count keeps its kind (#147)', async ({ page }, testInfo) => {
  await enter(page, testInfo);
  await page.goto('/libro');
  await goTo(page, 'Conciliar');
  await openWithProposal(page);
  await showPart(page, 'Transferencias');
  const transfers = page.getByRole('region', { name: 'Transferencias' });
  await choose(transfers, 'Ofrenda');
  await transfers.getByLabel('Monto').pressSequentially('10000');
  await transfers.getByLabel('Concepto (opcional)').fill(TOO_LONG);
  await transfers.getByRole('button', { name: 'Guardar transferencia' }).click();
  await expect(transfers.getByRole('alert')).toHaveText(REFUSAL);
  await chosen(transfers, 'Ofrenda');
});
