import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { entryLine, openAccountTransfer, openRecord, pickFund, save } from './ledger-page';
import { createPayment } from './line-items-page';
import { registerChurch, signInAndAccept } from './own-church';

/**
 * Issue 152: React resets a form after its action, also when the server refuses.
 * Saving again without touching anything must send what was chosen in the lists
 * and the boxes. Without touching: any change would put them back on the screen.
 */

/** Each test in a church of its own, signed in, with money in the fund General and a fund of its own. */
async function enter(page: Page, testInfo: TestInfo) {
  const church = registerChurch('Listas', 'Rosa Listas', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await create(page, '/fondos', 'Nombre del fondo nuevo', 'Crear fondo', FUND);
  await page.goto('/libro');
  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('90000');
  await pickFund(income, 'Ofrenda');
  await save(income, 'Ingreso');
  return church;
}

const FUND = 'Protemplo de prueba';
const INACTIVE = `El fondo «${FUND}» está inactivo: actívelo o elija otro.`;

async function create(page: Page, path: string, field: string, button: string, name: string) {
  await page.goto(path);
  await page.getByLabel(field).fill(name);
  await page.getByRole('button', { name: button }).click();
  await expect(page.getByRole('listitem').filter({ hasText: name })).toBeVisible();
}

/**
 * Turns the fund off or on in another tab: a form already open still offers it,
 * so the server refuses it while it is off and takes the same form once it is on.
 */
async function toggleFund(page: Page, button: 'Desactivar' | 'Activar') {
  const other = await page.context().newPage();
  await other.goto('/fondos');
  const fund = other.getByRole('listitem').filter({ hasText: FUND });
  await fund.getByRole('button', { name: button }).click();
  await expect(fund.getByRole('button', { name: button === 'Activar' ? 'Desactivar' : 'Activar' })).toBeVisible();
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
  await pickFund(expense, 'General');
  await expense.getByLabel('Ministerio').selectOption('Administración');
  await expense.getByLabel('Concepto').fill('Escobas de prueba');
  await save(expense, 'Gasto');

  await entryLine(page, 'Escobas de prueba').getByRole('link', { name: 'Editar' }).click();
  const edit = page.getByRole('form', { name: 'Editar movimiento' });
  const ministry = edit.getByLabel('Ministerio');
  const lineItem = edit.getByLabel(/^Rubro/);
  const relatedParty = edit.getByRole('checkbox', { name: /persona vinculada/ });
  await expect(selected(ministry)).toHaveText('Administración');
  await toggleFund(page, 'Desactivar');
  await pickFund(edit, FUND);
  await ministry.selectOption('Damas');
  await lineItem.selectOption('Aseo');
  await relatedParty.check();
  await edit.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(edit.getByRole('alert')).toHaveText(INACTIVE);
  await expect(selected(ministry)).toHaveText('Damas');
  await expect(selected(lineItem)).toHaveText('Aseo');
  await expect(relatedParty).toBeChecked();

  await toggleFund(page, 'Activar');
  await edit.getByRole('button', { name: 'Guardar cambios' }).click();
  // The fund of the entry goes negative with this expense: it is warned and saved all the same.
  await page.getByRole('link', { name: 'Volver al libro' }).or(page.getByRole('heading', { name: 'Libro', exact: true })).first().waitFor();
  await page.goto('/libro');
  await entryLine(page, 'Escobas de prueba').getByRole('link', { name: 'Editar' }).click();
  await expect(selected(ministry)).toHaveText('Damas');
  await expect(selected(lineItem)).toHaveText('Aseo');
  await expect(relatedParty).toBeChecked();
});

test('refused transfers keep their lists, and are saved with them (#152)', async ({ page }, testInfo) => {
  await enter(page, testInfo);
  await page.goto('/libro');

  const funds = page.getByRole('form', { name: 'Trasladar entre fondos' });
  await funds.getByLabel('Monto').pressSequentially('2000');
  await funds.getByLabel('Concepto').fill('Traslado de fondos de prueba');
  await funds.getByLabel('Fondo de origen').selectOption('General');
  await funds.getByLabel('Fondo de destino').selectOption(FUND);
  await funds.getByRole('radio', { name: /^Efectivo/ }).check({ force: true });
  await toggleFund(page, 'Desactivar');
  await funds.getByRole('button', { name: 'Registrar traslado entre fondos' }).click();
  await expect(funds.getByRole('alert')).toContainText('inactivo');
  await expect(selected(funds.getByLabel('Fondo de origen'))).toHaveText('General');
  await expect(selected(funds.getByLabel('Fondo de destino'))).toHaveText(FUND);

  await toggleFund(page, 'Activar');
  await funds.getByRole('button', { name: 'Registrar traslado entre fondos' }).click();
  await expect(entryLine(page, 'Traslado de fondos de prueba')).toBeVisible();

  const accounts = await openAccountTransfer(page);
  const origin = accounts.getByRole('radiogroup', { name: 'Cuenta de origen' }).getByRole('radio', { name: /^Efectivo/ });
  const destination = accounts.getByRole('radiogroup', { name: 'Cuenta de destino' }).getByRole('radio', { name: /^Nequi del tesorero/ });
  await accounts.getByLabel('Monto').pressSequentially('1000');
  await accounts.getByLabel('Concepto (opcional)').fill('Consignación de prueba');
  await accounts.getByLabel('Fondo', { exact: true }).selectOption(FUND);
  await origin.check({ force: true });
  await destination.check({ force: true });
  await toggleFund(page, 'Desactivar');
  await accounts.getByRole('button', { name: 'Registrar traslado entre cuentas' }).click();
  await expect(accounts.getByRole('alert')).toContainText('inactivo');
  await expect(selected(accounts.getByLabel('Fondo', { exact: true }))).toHaveText(FUND);
  await expect(origin).toBeChecked();
  await expect(destination).toBeChecked();

  await toggleFund(page, 'Activar');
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
