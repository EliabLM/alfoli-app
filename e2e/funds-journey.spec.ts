import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll } from './layout';
import { openRecord, pickAccount, pickFund, save } from './ledger-page';
import { goTo, signOut } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

/**
 * The whole of spec 168 (issue 174): a fund created from the distribution gets
 * money when the reconciliation closes, spends it in outflows that stay out of
 * the book and of the next reconciliation, and a pastor reads it all. Its own
 * church: it closes a reconciliation. Invented figures.
 */

const FUND = 'Ayuda social';

const distribution = (page: Page) => page.getByRole('region', { name: 'Reparto', exact: true });
const card = (page: Page, balance: string) => page.getByRole('link', { name: `${FUND}: saldo ${balance}. Abrir su libro`, exact: true });
const outflowForm = (page: Page) => page.getByRole('form', { name: /salida/i });
const movement = (page: Page, concept: string) => page.getByRole('listitem', { name: concept, exact: true });
const balance = (page: Page) => page.getByText('Saldo del fondo').locator('..');

async function recordOutflow(page: Page, concept: string, amount: string) {
  await outflowForm(page).getByLabel('Concepto').fill(concept);
  await outflowForm(page).getByLabel('Monto').fill(amount);
  await outflowForm(page).getByRole('button', { name: 'Registrar salida' }).click();
  await expect(movement(page, concept).first()).toBeVisible();
}

/** The treasurer invites a pastor from Equipo, signs out, and the pastor accepts with a clave. */
async function enterAsNewPastor(page: Page, church: ReturnType<typeof registerChurch>) {
  const email = `pastor-de-${church.email}`;
  await goTo(page, 'Equipo');
  await page.getByRole('button', { name: 'Invitar a un pastor' }).filter({ visible: true }).click();
  const invite = page.getByRole('dialog', { name: 'Invitar a un pastor' });
  await invite.getByLabel('Correo del pastor').fill(email);
  await invite.getByRole('button', { name: 'Crear invitación' }).click();
  const ready = page.getByRole('dialog', { name: 'Invitación lista' });
  const link = await ready.getByLabel('Enlace de la invitación').inputValue();
  await ready.getByRole('button', { name: 'Listo' }).click();
  await signOut(page);
  await page.goto(link);
  await page.getByLabel('Su nombre').fill('Samuel Ortiz');
  await page.getByLabel('Cree una clave').fill('clave-del-pastor-1');
  await page.getByRole('button', { name: 'Crear clave y entrar' }).click();
  await expect(page.getByText('Samuel Ortiz · Pastor')).toBeVisible();
}

test('a fund created from the distribution gets money, spends it outside the book, and the pastor only reads', async ({ page }, testInfo) => {
  // The whole spec in one journey: each expect keeps its own 5 s.
  test.setTimeout(180_000);
  const church = registerChurch('Recorrido', 'Rosa Recorrido', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);

  // The money of the meeting.
  await page.goto('/libro');
  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('3000000');
  await pickFund(income, 'Ofrenda');
  await pickAccount(income, 'Efectivo');
  await save(income, 'Ingreso');

  // The screen Fondos: the church starts with the tithe of tithes only.
  await goTo(page, 'Fondos');
  await expect(page.getByRole('listitem', { name: 'Diezmo de diezmos', exact: true })).toContainText('Recibe el 10 % de los diezmos');

  // 1. The treasurer creates a fund from the distribution and transfers money to it.
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const payroll = distribution(page).getByRole('group', { name: /^Nómina/ });
  await payroll.getByLabel('Concepto de Nómina').fill('Pastor Samuel Ortiz');
  await payroll.getByLabel('Monto de Pastor Samuel Ortiz en Efectivo').pressSequentially('1000000');

  await distribution(page).getByRole('button', { name: 'Crear fondo' }).click();
  const dialog = page.getByRole('dialog', { name: 'Crear fondo' });
  await dialog.getByLabel('Nombre').fill(FUND);
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('reparto-crear-fondo.png') });
  await dialog.getByRole('button', { name: 'Crear fondo' }).click();
  await expect(dialog).toHaveCount(0);

  const line = distribution(page).getByRole('group', { name: FUND, exact: true });
  await expect(line).toContainText('Fondo nuevo');
  await expect(
    distribution(page).getByRole('status').filter({ hasText: `Se creó el fondo «${FUND}». Su línea quedó en el reparto en $0; lo ya llenado sigue igual.` }),
  ).toBeVisible();
  await expect(line.getByLabel(`Monto de ${FUND} en Efectivo`)).toHaveValue('');
  // What was filled stays.
  await expect(payroll.getByLabel('Monto de Pastor Samuel Ortiz en Efectivo')).toHaveValue('1.000.000');
  await line.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('reparto-fondo-nuevo.png') });

  // «Guardado» is already there from the save of the new line: wait for the one that carries the amount.
  const amountSaved = page.waitForResponse((response) => response.request().postData()?.includes('500.000') ?? false);
  await line.getByLabel(`Monto de ${FUND} en Efectivo`).pressSequentially('500000');
  await amountSaved;
  await expect(distribution(page).getByRole('status').filter({ hasText: 'Guardado' })).toHaveText('Guardado · la conciliación sigue abierta');
  await expectNoSidewaysScroll(page);
  await page.reload();
  await expect(line.getByLabel(`Monto de ${FUND} en Efectivo`)).toHaveValue('500.000');

  // 2. Closing the reconciliation, the transfer enters the ledger of the fund.
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(distribution(page)).toHaveCount(0);

  await goTo(page, 'Fondos');
  await card(page, '$500.000').click();
  await expect(page.getByRole('heading', { level: 1, name: FUND })).toBeVisible();
  const entered = page.getByRole('listitem').filter({ hasText: 'Entra $500.000' });
  await expect(entered).toContainText('quincena del');

  // 3. Two outflows, one repeated and the other corrected.
  await recordOutflow(page, 'Mercado: familia Ejemplo', '150000');
  await recordOutflow(page, 'Transporte: Luis Pérez', '80000');
  await movement(page, 'Transporte: Luis Pérez').getByRole('button', { name: 'Repetir' }).click();
  await expect(outflowForm(page).getByLabel('Monto')).toHaveValue('80.000');
  await outflowForm(page).getByLabel('Monto').fill('90000');
  await outflowForm(page).getByRole('button', { name: 'Registrar salida' }).click();
  await expect(movement(page, 'Transporte: Luis Pérez')).toHaveCount(2);
  await movement(page, 'Mercado: familia Ejemplo').getByRole('button', { name: 'Corregir' }).click();
  await outflowForm(page).getByLabel('Monto').fill('120000');
  await outflowForm(page).getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(movement(page, 'Mercado: familia Ejemplo')).toContainText('Sale $120.000');
  await expect(balance(page)).toContainText('$210.000');
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('libro-del-fondo.png'), fullPage: true });

  // 4. None of it shows in the book, nor in the next reconciliation.
  await goTo(page, 'Libro');
  await expect(page.getByRole('heading', { level: 1, name: 'Libro' })).toBeVisible();
  await expect(page.getByText('Pastor Samuel Ortiz').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/Transporte: Luis Pérez|Mercado: familia Ejemplo/)).toHaveCount(0);
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  // The next distribution starts with the line of the fund, no longer new.
  await expect(line.getByLabel(`Monto de ${FUND} en Efectivo`)).toHaveValue('500.000');
  await expect(line).not.toContainText('Fondo nuevo');
  await expect(page.getByRole('heading', { name: 'No hay movimientos pendientes' }).or(page.getByText('No hay movimientos pendientes.', { exact: false })).first()).toBeVisible();
  await expect(page.getByText(/Transporte: Luis Pérez|Mercado: familia Ejemplo/)).toHaveCount(0);
  // 3.000.000 of the offering less 1.500.000 of the distribution: the outflows take nothing from the General.
  await expect(distribution(page).getByRole('region', { name: 'Lo que queda' })).toContainText('de $1.500.000');

  // 5. The pastor sees it all, without forms.
  await enterAsNewPastor(page, church);
  await goTo(page, 'Fondos');
  await expect(card(page, '$210.000')).toBeVisible();
  await expect(page.getByRole('main').getByRole('button', { name: /Crear|Renombrar|Desactivar|Reactivar/ })).toHaveCount(0);
  await card(page, '$210.000').click();
  await expect(page.getByRole('heading', { level: 1, name: FUND })).toBeVisible();
  await expect(movement(page, 'Mercado: familia Ejemplo')).toContainText('Sale $120.000');
  await expect(movement(page, 'Transporte: Luis Pérez')).toHaveCount(2);
  await expect(entered).toBeVisible();
  await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('button', { name: /Registrar|Repetir|Corregir|Borrar/ })).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await goTo(page, 'Actas');
  await expect(distribution(page)).toContainText('Usted ve el reparto en modo de solo lectura.');
  await expect(line).toContainText('Efectivo $500.000');
  await expect(distribution(page).getByRole('button')).toHaveCount(0);
  await expect(distribution(page).getByRole('textbox')).toHaveCount(0);
});
