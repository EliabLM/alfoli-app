import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { createDb } from '../src/server/db';
import { createFund } from '../src/server/treasury';
import { showPart } from './count-page';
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

async function sendLosingTheResponse(page: Page, form: Locator, button: string) {
  let lost = false;
  await page.route('**/*', async (route) => {
    if (lost || !route.request().headers()['next-action']) return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort('internetdisconnected');
  });
  await form.getByRole('button', { name: button }).click();
  await expect(form.getByRole('alert')).toContainText('No sabemos si se guardó');
  await page.unrouteAll();
}

test('repetir un envío sin respuesta en el conteo no registra la plata dos veces', async ({ page }, testInfo) => {
  await fresh(page, testInfo, 'RepiteConteo');
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  await expect(page.getByRole('region', { name: 'Reparto', exact: true }).getByRole('button', { name: 'Agregar' })).toBeEnabled();

  await showPart(page, 'Sobres');
  const envelopes = page.getByRole('region', { name: 'Sobres' });
  const envelope = async () => {
    await envelopes.getByRole('checkbox', { name: 'Anónimo' }).check();
    await envelopes.getByLabel('Monto').pressSequentially('5000');
  };
  await envelope();
  await sendLosingTheResponse(page, envelopes, 'Guardar sobre');
  await envelopes.getByRole('button', { name: 'Guardar sobre' }).click();
  await expect(envelopes.getByLabel('Monto')).toHaveValue('');
  await expect(envelopes.getByTestId('envelopes-total')).toHaveText('$5.000');

  await envelope();
  await envelopes.getByRole('button', { name: 'Guardar sobre' }).click();
  await expect(envelopes.getByTestId('envelopes-total')).toHaveText('$10.000');

  await showPart(page, 'Ofrendas');
  const offerings = page.getByRole('region', { name: 'Ofrendas en efectivo' });
  await offerings.getByLabel('Monto').pressSequentially('3000');
  await sendLosingTheResponse(page, offerings, 'Guardar ofrenda');
  await offerings.getByRole('button', { name: 'Guardar ofrenda' }).click();
  await expect(offerings.getByLabel('Monto')).toHaveValue('');
  await expect(offerings.getByTestId('loose-cash-total')).toHaveText('$3.000');

  await showPart(page, 'Transferencias');
  const transfers = page.getByRole('region', { name: 'Transferencias' });
  await transfers.getByRole('radio', { name: 'Ofrenda' }).check({ force: true });
  await transfers.getByLabel('Monto').pressSequentially('7000');
  await sendLosingTheResponse(page, transfers, 'Guardar transferencia');
  await transfers.getByRole('button', { name: 'Guardar transferencia' }).click();
  await expect(transfers.getByLabel('Monto')).toHaveValue('');
  await expect(transfers.getByTestId('transfers-offerings')).toHaveText('$7.000');
});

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
