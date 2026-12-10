import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { createDb } from '../src/server/db';
import { inChurchOf } from '../src/server/treasury';
import { accountBalances, entryLine, isPhone, openAccountTransfer, openRecord, pickAccount, pickFund, save } from './ledger-page';
import { registerChurch, signInAndAccept } from './own-church';

/**
 * The book by account (spec 155, issue 158): a third account, an expense that
 * leaves it below zero, the balances that filter the book, and the transfer
 * between accounts that fixes it.
 */

/** Adds «Nequi del pastor» to the church, as the catalog of accounts will (issue 160). */
async function addPastorNequi(email: string) {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id: userId } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    await inChurchOf(db, userId, ({ tx, churchId }) =>
      tx.moneyAccount.create({ data: { id: randomUUID(), churchId, name: 'Nequi del pastor' } }),
    );
  } finally {
    await db.$disconnect();
  }
}

async function enter(page: Page, tag: string) {
  const church = registerChurch('Cuentas', 'Rosa Cuentas', tag);
  await addPastorNequi(church.email);
  await signInAndAccept(page, church);
  await page.goto('/libro');
  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('100000');
  await pickFund(income, 'Ofrendas');
  await income.getByLabel('Concepto').fill('Ofrenda en efectivo');
  await save(income, 'Ingreso');
}

test('libro por cuenta: an expense warns before leaving its account below zero, the book says so in red, and touching an account filters', async ({
  page,
}, testInfo) => {
  test.slow();
  await enter(page, `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);

  const expense = await openRecord(page, 'Gasto');
  await expense.getByLabel('Monto').pressSequentially('60000');
  await pickFund(expense, 'Ofrendas');
  await expense.getByLabel('Ministerio').selectOption('Administración');
  await expense.getByLabel('Concepto').fill('Gasto desde el Nequi del pastor');
  await expect(expense.getByRole('radio', { name: /^Efectivo/ })).toBeChecked();
  await expect(expense.getByRole('radio', { name: /^Efectivo/ })).toHaveAccessibleName('Efectivo Saldo $100.000');
  await pickAccount(expense, 'Nequi del pastor');
  await expect(expense.getByText('Este gasto deja «Nequi del pastor» en −$60.000. Revise que la plata salió de esa cuenta. Puede registrarlo igual.')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('gasto-aviso-cuenta.png') });
  await save(expense, 'Gasto');
  await expect(page.getByText('Este gasto deja «Nequi del pastor» en −$60.000. Revise que la plata salió de esa cuenta.')).toBeVisible();

  await expect(page.getByRole('alert').filter({ hasText: 'Saldo en negativo.' })).toHaveText(
    'Saldo en negativo. Nequi del pastor está en −$60.000. Revise si registró una salida en la cuenta equivocada.',
  );
  const byAccount = await accountBalances(page);
  await expect(byAccount.getByRole('listitem')).toHaveText(['Efectivo$100.000', 'Nequi del tesorero$0', 'Nequi del pastor · En negativo−$60.000']);
  await expect(entryLine(page, 'Gasto desde el Nequi del pastor')).toContainText('Nequi del pastor');

  // Touching an account filters the book by it; touching it again shows everything.
  await byAccount.getByRole('button', { name: /^Nequi del pastor/ }).click();
  await expect(page).toHaveURL(/cuenta=/);
  await expect(entryLine(page, 'Gasto desde el Nequi del pastor')).toBeVisible();
  await expect(entryLine(page, 'Ofrenda en efectivo')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('libro-filtrado-por-cuenta.png'), fullPage: true });
  await (await accountBalances(page)).getByRole('button', { name: /^Nequi del pastor/ }).click();
  await expect(entryLine(page, 'Ofrenda en efectivo')).toHaveCount(1);
});

test('trasladar entre cuentas: the money goes from one account to the other, the fund and the total stay', async ({ page }, testInfo) => {
  test.slow();
  await enter(page, `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);

  const transfer = await openAccountTransfer(page);
  await expect(transfer.getByText('De su Nequi al del pastor, o consignar el efectivo. El fondo y el total no cambian.')).toBeVisible();
  await transfer.getByLabel('Monto').pressSequentially('40000');
  await transfer.getByLabel('Fondo').selectOption({ label: 'Ofrendas' });
  const from = transfer.getByRole('radiogroup', { name: 'Cuenta de origen' });
  const to = transfer.getByRole('radiogroup', { name: 'Cuenta de destino' });
  await pickAccount(from, 'Efectivo');
  await expect(to.getByRole('radio', { name: /^Efectivo/ })).toBeDisabled();
  await pickAccount(to, 'Nequi del pastor');
  await page.screenshot({ path: testInfo.outputPath('trasladar-entre-cuentas.png') });
  await transfer.getByRole('button', { name: 'Registrar traslado entre cuentas' }).click();
  await expect(transfer).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('Traslado registrado: $40.000 de Efectivo a Nequi del pastor.');

  const row = entryLine(page, 'Traslado entre cuentas');
  await expect(row).toContainText('Efectivo → Nequi del pastor');
  await expect(row).toContainText('$40.000');
  const byAccount = await accountBalances(page);
  await expect(byAccount.getByRole('listitem')).toHaveText(['Efectivo$60.000', 'Nequi del tesorero$0', 'Nequi del pastor$40.000']);
  if (isPhone(page)) await page.getByRole('tab', { name: 'Por fondo' }).click();
  await expect(page.getByRole('region', { name: 'Saldos por fondo' }).getByRole('listitem').filter({ hasText: 'Ofrendas' })).toContainText('$100.000');

  // Filtered by the account it came into, it shows with its sign.
  await (await accountBalances(page)).getByRole('button', { name: /^Nequi del pastor/ }).click();
  await expect(entryLine(page, 'Traslado entre cuentas')).toContainText(isPhone(page) ? '+$40.000' : '$40.000');
});
