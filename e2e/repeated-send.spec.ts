import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { createDb } from '../src/server/db';
import { createFund } from '../src/server/treasury';
import { sendLosingTheResponse } from './lost-response';
import { entryLine, openAccountTransfer, openRecord, pickAccount, pickFund } from './ledger-page';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

async function fresh(page: Page, testInfo: TestInfo, kind: string) {
  const church = registerChurch(kind, `Rosa ${kind}`, `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  return church;
}

async function setAsideFund(email: string) {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return await createFund(db, id, { name: 'Protemplo inventado', openingBalance: '900.000' });
  } finally {
    await db.$disconnect();
  }
}

test('repetir un envío sin respuesta en el Libro no registra la plata dos veces', async ({ page }, testInfo) => {
  await fresh(page, testInfo, 'RepiteLibro');
  await goTo(page, 'Libro');
  const lines = (concept: string) => entryLine(page, concept).filter({ visible: true });

  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('100000');
  await pickFund(income, 'Ofrenda');
  await income.getByLabel('Concepto').fill('Ingreso inventado');
  await sendLosingTheResponse(page, income, 'Guardar ingreso');
  await income.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(income).toHaveCount(0);
  await expect(lines('Ingreso inventado')).toHaveCount(1);

  const again = await openRecord(page, 'Ingreso');
  await again.getByLabel('Monto').pressSequentially('100000');
  await pickFund(again, 'Ofrenda');
  await again.getByLabel('Concepto').fill('Ingreso inventado');
  await again.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(again).toHaveCount(0);
  await expect(lines('Ingreso inventado')).toHaveCount(2);

  const expense = await openRecord(page, 'Gasto');
  await expense.getByLabel('Monto').pressSequentially('2000');
  await expense.getByLabel('Ministerio').selectOption({ index: 1 });
  await expense.getByLabel('Concepto').fill('Gasto inventado');
  await sendLosingTheResponse(page, expense, 'Guardar gasto');
  await expense.getByRole('button', { name: 'Guardar gasto' }).click();
  await expect(expense).toHaveCount(0);
  await expect(lines('Gasto inventado')).toHaveCount(1);

  const transfer = await openAccountTransfer(page);
  await transfer.getByLabel('Monto').pressSequentially('1000');
  await transfer.getByLabel('Concepto (opcional)').fill('Traslado inventado');
  await pickAccount(transfer.getByRole('group', { name: 'Sale de' }), 'Efectivo');
  await pickAccount(transfer.getByRole('group', { name: 'Llega a' }), 'Nequi del tesorero');
  await sendLosingTheResponse(page, transfer, 'Registrar traslado entre cuentas');
  await transfer.getByRole('button', { name: 'Registrar traslado entre cuentas' }).click();
  await expect(transfer).toHaveCount(0);
  await expect(lines('Traslado inventado')).toHaveCount(1);
});

test('repetir una salida sin respuesta no la registra dos veces', async ({ page }, testInfo) => {
  const church = await fresh(page, testInfo, 'RepiteSalida');
  const fund = await setAsideFund(church.email);
  await page.goto(`/fondos/${fund.id}`);
  const form = page.getByRole('form', { name: 'Registrar salida' });
  const outflows = page.getByRole('listitem', { name: 'Salida inventada' });
  const outflow = async () => {
    await form.getByLabel('Concepto').fill('Salida inventada');
    await form.getByLabel('Monto').pressSequentially('5000');
  };

  await outflow();
  await sendLosingTheResponse(page, form, 'Registrar salida');
  await form.getByRole('button', { name: 'Registrar salida' }).click();
  await expect(form.getByLabel('Concepto')).toHaveValue('');
  await expect(page.getByText('Se registró la salida.')).toBeVisible();
  await expect(outflows).toHaveCount(1);

  await outflow();
  await form.getByRole('button', { name: 'Registrar salida' }).click();
  await expect(form.getByLabel('Concepto')).toHaveValue('');
  await expect(outflows).toHaveCount(2);
});
