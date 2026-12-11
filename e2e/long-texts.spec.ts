import { expect, test, type Locator } from '@playwright/test';
import { showPart } from './count-page';
import { entryLine, openAccountTransfer, openRecord, pickFund, save } from './ledger-page';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

/**
 * Issue 142: a text over its limit is refused whole with its message, never cut
 * by the browser. Every one is pasted, which is what `maxlength` cuts in silence.
 */

/** A text one character over `limit`, with no spaces the server could collapse. */
const over = (limit: number) => 'x'.repeat(limit + 1);

async function paste(field: Locator, text: string) {
  const page = field.page();
  await page.evaluate((value) => navigator.clipboard.writeText(value), text);
  await field.fill('');
  await field.press('ControlOrMeta+v');
  await expect(field).toHaveValue(text);
}

/** Saves and expects the refusal, with the whole text still in the field. */
async function refused(scope: Locator, field: Locator, button: string, message: string) {
  const text = await field.inputValue();
  await scope.getByRole('button', { name: button }).click();
  await expect(scope.getByRole('alert')).toHaveText(message);
  await expect(field).toHaveValue(text);
}

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
});

test('a pasted name over 60 characters is refused whole in funds, ministries and line items (#142)', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Nombres', 'Rosa Nombres', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);

  const catalogs = [
    { path: '/fondos', noun: 'fondo' },
    { path: '/ministerios', noun: 'ministerio' },
  ];
  for (const { path, noun } of catalogs) {
    const message = `El nombre del ${noun} debe tener como máximo 60 caracteres.`;
    await page.goto(path);

    // Creating: what was typed and marked stays, to be corrected.
    const create = page.locator('form').filter({ has: page.getByLabel(`Nombre del ${noun} nuevo`) });
    const field = create.getByLabel(`Nombre del ${noun} nuevo`);
    await paste(field, over(60));
    if (noun === 'fondo') await create.getByRole('checkbox').check();
    await refused(create, field, `Crear ${noun}`, message);
    if (noun === 'fondo') await expect(create.getByRole('checkbox')).toBeChecked();
    await page.screenshot({ path: testInfo.outputPath(`${noun}-nuevo.png`) });

    // Corrected, it is saved and the form is empty again.
    await field.fill(`Prueba ${noun}`);
    await create.getByRole('button', { name: `Crear ${noun}` }).click();
    const item = page.getByRole('listitem').filter({ hasText: `Prueba ${noun}` });
    await expect(item).toBeVisible();
    await expect(field).toHaveValue('');
    if (noun === 'fondo') await expect(create.getByRole('checkbox')).not.toBeChecked();

    // Renaming.
    await item.getByRole('button', { name: 'Renombrar' }).click();
    const rename = item.getByLabel('Nuevo nombre');
    await paste(rename, over(60));
    await refused(item, rename, 'Guardar', message);
    await item.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.getByText('xxxxxxxxxx')).toHaveCount(0);
  }

  // A line item has one form for creating and for editing.
  const message = 'El nombre del rubro debe tener como máximo 60 caracteres.';
  await page.goto('/rubros');
  await page.getByRole('button', { name: 'Crear rubro' }).click();
  const create = page.getByRole('form', { name: 'Rubro nuevo' });
  await paste(create.getByLabel('Nombre'), over(60));
  await refused(create, create.getByLabel('Nombre'), 'Guardar', message);
  await page.screenshot({ path: testInfo.outputPath('rubro-nuevo.png') });
  await create.getByLabel('Nombre').fill('Prueba rubro');
  await create.getByRole('button', { name: 'Guardar' }).click();
  const item = page.getByRole('listitem').filter({ hasText: 'Prueba rubro' });
  await expect(item).toBeVisible();

  await item.getByRole('button', { name: 'Editar' }).click();
  const edit = page.getByRole('form', { name: 'Editar rubro' });
  await paste(edit.getByLabel('Nombre'), over(60));
  await refused(edit, edit.getByLabel('Nombre'), 'Guardar', message);
  await edit.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByText('xxxxxxxxxx')).toHaveCount(0);
});

test('a pasted concept, note or reason over its limit is refused whole, never cut (#142)', async ({ page }, testInfo) => {
  // The book, a whole reconciliation and a reversal in one church.
  test.slow();
  const church = registerChurch('Textos', 'Rosa Textos', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  const conceptMessage = 'El concepto debe tener como máximo 200 caracteres.';

  // An income of the book.
  await page.goto('/libro');
  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('20000');
  await pickFund(income, 'Ofrenda');
  await paste(income.getByLabel('Concepto'), over(200));
  await refused(income, income.getByLabel('Concepto'), 'Guardar ingreso', conceptMessage);
  await page.screenshot({ path: testInfo.outputPath('libro-concepto.png') });
  await income.getByLabel('Concepto').fill('Ofrenda de prueba');
  await save(income, 'Ingreso');

  // Both transfers of the book: between funds below it, between accounts in its panel.
  const funds = page.getByRole('form', { name: 'Trasladar entre fondos' });
  await paste(funds.getByLabel('Concepto'), over(200));
  await funds.getByRole('button', { name: 'Registrar traslado entre fondos' }).click();
  // The service reports every problem at once: the concept is one of them.
  await expect(funds.getByRole('alert')).toContainText(conceptMessage);
  await expect(funds.getByLabel('Concepto')).toHaveValue(over(200));

  const accounts = await openAccountTransfer(page);
  await accounts.getByLabel('Monto').pressSequentially('1000');
  await accounts.getByLabel('Fondo', { exact: true }).selectOption('General');
  await accounts.getByRole('radiogroup', { name: 'Cuenta de origen' }).getByRole('radio', { name: /^Efectivo/ }).check({ force: true });
  await accounts.getByRole('radiogroup', { name: 'Cuenta de destino' }).getByRole('radio', { name: /^Nequi del tesorero/ }).check({ force: true });
  await paste(accounts.getByLabel('Concepto (opcional)'), over(200));
  await accounts.getByRole('button', { name: 'Registrar traslado entre cuentas' }).click();
  await expect(accounts.getByRole('alert')).toContainText(conceptMessage);
  await expect(accounts.getByLabel('Concepto (opcional)')).toHaveValue(over(200));
  await accounts.getByRole('button', { name: 'Cerrar sin guardar' }).click();

  // The count: a cash offering and an offering by transfer.
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  await showPart(page, 'Ofrendas');
  const offerings = page.getByRole('region', { name: 'Ofrendas en efectivo' });
  await offerings.getByLabel('Monto').pressSequentially('10000');
  await paste(offerings.getByLabel('Concepto (opcional)'), over(200));
  await refused(offerings, offerings.getByLabel('Concepto (opcional)'), 'Guardar ofrenda', conceptMessage);

  await showPart(page, 'Transferencias');
  const transfers = page.getByRole('region', { name: 'Transferencias' });
  await transfers.getByRole('radio', { name: 'Ofrenda' }).check({ force: true });
  await transfers.getByLabel('Monto').pressSequentially('10000');
  await paste(transfers.getByLabel('Concepto (opcional)'), over(200));
  await refused(transfers, transfers.getByLabel('Concepto (opcional)'), 'Guardar transferencia', conceptMessage);

  // The note of the real money.
  await showPart(page, 'Plata real');
  const cash = page.getByRole('region', { name: 'Plata real' }).getByRole('group', { name: 'Efectivo' });
  await cash.getByLabel('Efectivo que tienen los pastores').pressSequentially('20000');
  await paste(cash.getByLabel('Nota de la diferencia'), over(500));
  await refused(cash, cash.getByLabel('Nota de la diferencia'), 'Guardar', 'La nota debe tener como máximo 500 caracteres.');

  // The reason of a reversal, of the income once reconciled.
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(open).toHaveCount(0);

  await page.goto('/libro');
  await entryLine(page, 'Ofrenda de prueba').getByRole('link', { name: 'Anular Ofrenda de prueba' }).click();
  const reversal = page.locator('form').filter({ has: page.getByLabel('Motivo') });
  await paste(reversal.getByLabel('Motivo'), over(500));
  await refused(reversal, reversal.getByLabel('Motivo'), 'Anular movimiento', 'El motivo debe tener como máximo 500 caracteres.');
  await page.screenshot({ path: testInfo.outputPath('anular-motivo.png') });
});
