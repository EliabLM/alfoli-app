import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { entryLine, openAccountTransfer, openRecord, pickFund, save } from './ledger-page';
import { createPayment } from './line-items-page';
import { registerChurch, signInAndAccept } from './own-church';

/**
 * Issue 152: React resets a form after its action, also when the server refuses.
 * Saving again without touching anything must send what was chosen in the lists
 * and the boxes. Without touching: any change would put them back on the screen.
 */

/** Each test in a church of its own, signed in, with money in the fund General. */
async function enter(page: Page, testInfo: TestInfo) {
  const church = registerChurch('Listas', 'Rosa Listas', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await page.goto('/libro');
  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('90000');
  await pickFund(income, 'Ofrenda');
  await save(income, 'Ingreso');
  return church;
}

async function create(page: Page, path: string, field: string, button: string, name: string) {
  await page.goto(path);
  await page.getByLabel(field).fill(name);
  await page.getByRole('button', { name: button }).click();
  await expect(page.getByRole('listitem').filter({ hasText: name })).toBeVisible();
}

/**
 * Turns an item of a list off or on in another tab: a form already open still
 * offers it, so the server refuses it while it is off and takes the same form
 * once it is on. The expense and the transfer between accounts are of the fund
 * General (issue 173), which is never off: the ministry and the account are.
 */
async function toggle(page: Page, path: string, name: string, button: string, then: string) {
  const other = await page.context().newPage();
  await other.goto(path);
  const item = other.getByRole('listitem').filter({ hasText: name }).first();
  await item.getByRole('button', { name: button }).click();
  await expect(item.getByRole('button', { name: then })).toBeVisible();
  await other.close();
}

const selected = (list: Locator) => list.locator('option:checked');

test('a refused correction keeps its lists and its box, and is saved with them (#152)', async ({ page }, testInfo) => {
  await enter(page, testInfo);
  await create(page, '/ministerios', 'Nombre del ministerio nuevo', 'Crear ministerio', 'Damas');
  await page.goto('/rubros');
  await createPayment(page, 'Aseo');
  await page.goto('/libro');
  const expense = await openRecord(page, 'Gasto');
  await expense.getByLabel('Monto').pressSequentially('5000');
  await expense.getByLabel('Ministerio').selectOption('Administración');
  await expense.getByLabel('Concepto').fill('Escobas de prueba');
  await save(expense, 'Gasto');

  await entryLine(page, 'Escobas de prueba').getByRole('link', { name: 'Editar' }).click();
  const edit = page.getByRole('form', { name: 'Editar movimiento' });
  const ministry = edit.getByLabel('Ministerio');
  const lineItem = edit.getByLabel(/^Rubro/);
  const relatedParty = edit.getByRole('checkbox', { name: /persona vinculada/ });
  await expect(selected(ministry)).toHaveText('Administración');
  await toggle(page, '/ministerios', 'Damas', 'Desactivar', 'Activar');
  await ministry.selectOption('Damas');
  await lineItem.selectOption('Aseo');
  await relatedParty.check();
  await edit.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(edit.getByRole('alert')).toHaveText('El ministerio «Damas» está inactivo: actívelo o elija otro.');
  await expect(selected(ministry)).toHaveText('Damas');
  await expect(selected(lineItem)).toHaveText('Aseo');
  await expect(relatedParty).toBeChecked();

  await toggle(page, '/ministerios', 'Damas', 'Activar', 'Desactivar');
  await edit.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('heading', { name: 'Libro', exact: true })).toBeVisible();
  await entryLine(page, 'Escobas de prueba').getByRole('link', { name: 'Editar' }).click();
  await expect(selected(ministry)).toHaveText('Damas');
  await expect(selected(lineItem)).toHaveText('Aseo');
  await expect(relatedParty).toBeChecked();
});

test('a refused transfer between accounts keeps its accounts, and is saved with them (#152)', async ({ page }, testInfo) => {
  await enter(page, testInfo);
  await page.goto('/libro');

  const accounts = await openAccountTransfer(page);
  const origin = accounts.getByRole('radiogroup', { name: 'Cuenta de origen' }).getByRole('radio', { name: /^Efectivo/ });
  const destination = accounts.getByRole('radiogroup', { name: 'Cuenta de destino' }).getByRole('radio', { name: /^Nequi del tesorero/ });
  await accounts.getByLabel('Monto').pressSequentially('1000');
  await accounts.getByLabel('Concepto (opcional)').fill('Consignación de prueba');
  await origin.check({ force: true });
  await destination.check({ force: true });
  await toggle(page, '/cuentas', 'Nequi del tesorero', 'Desactivar', 'Reactivar');
  await accounts.getByRole('button', { name: 'Registrar traslado entre cuentas' }).click();
  await expect(accounts.getByRole('alert')).toContainText('desactivada');
  await expect(origin).toBeChecked();
  await expect(destination).toBeChecked();

  await toggle(page, '/cuentas', 'Nequi del tesorero', 'Reactivar', 'Desactivar');
  await accounts.getByRole('button', { name: 'Registrar traslado entre cuentas' }).click();
  await expect(accounts).toHaveCount(0);
  await expect(entryLine(page, 'Consignación de prueba')).toBeVisible();
});

test('a refused close keeps who was present and sends it again (#152)', async ({ page }, testInfo) => {
  const church = await enter(page, testInfo);
  await page.goto('/conciliacion');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  const present = open.getByRole('checkbox', { name: church.treasurer });
  await present.check();
  const userId = await present.getAttribute('value');

  // Closed in another tab: this one is refused, as many times as it is sent.
  const other = await page.context().newPage();
  await other.goto('/conciliacion');
  const there = other.getByRole('region', { name: /conciliación abierta/i });
  await there.getByRole('checkbox', { name: church.treasurer }).check();
  await there.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await other.getByRole('alertdialog').getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(there).toHaveCount(0);
  await other.close();

  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Cerrar conciliación' });
  const close = dialog.getByRole('button', { name: 'Cerrar', exact: true });
  await close.click();
  await expect(dialog.getByRole('alert')).toContainText('ya está cerrada');
  await expect(present).toBeChecked();

  const again = page.waitForRequest((request) => request.method() === 'POST');
  await close.click();
  expect((await again).postData()).toMatch(new RegExp(`attendeeIds"\\r\\n\\r\\n${userId}\\r\\n`));
});
