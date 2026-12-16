import { expect, test, type Locator, type Page } from '@playwright/test';
import { addMember } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { openRecord, pickFund } from './ledger-page';
import { goTo } from './navigation';
import { attemptTag, registerChurch, signInAndAccept } from './own-church';
import { openWithProposal } from './open-reconciliation';

const totalsOf = (scope: Page | Locator) => scope.getByRole('region', { name: 'Totales de diezmos' });

async function closeMeeting(page: Page, treasurer: string) {
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Abrir conciliación' })).toBeVisible();
}

async function bothThemes(page: Page, path: (name: string) => string, name: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: path(`${name}-${colorScheme}.png`) });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

async function saveTithe(form: Locator, member: string, amount: string) {
  await form.getByLabel('Miembro que diezma').fill(member.slice(0, 5));
  await form.getByRole('option', { name: new RegExp(member) }).click();
  await form.getByLabel('Monto').pressSequentially(amount);
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(form.getByLabel('Monto')).toHaveValue('');
}

test('totales de diezmos: the fortnight goes up with each tithe and the previous balance stays', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Totales', 'Rosa Totales', attemptTag(testInfo));
  await signInAndAccept(page, church);
  for (const name of ['Familia Ríos Prueba', 'Marta Inventada']) await addMember(page, name);
  await goTo(page, 'Conciliar');
  await openWithProposal(page);
  await expect(page.getByRole('region', { name: /conciliación abierta/i })).toBeVisible();
  await expect(totalsOf(page)).toHaveCount(0);

  await page.goto('/libro');
  let form = await openRecord(page, 'Ingreso');
  await expect(totalsOf(form)).toHaveCount(0);
  await pickFund(form, 'Ofrenda');
  await expect(totalsOf(form)).toHaveCount(0);
  await pickFund(form, 'Diezmo');
  const totals = totalsOf(form);
  const fortnight = totals.getByTestId('fortnight-tithes');
  const previous = totals.getByTestId('previous-tithes-balance');
  await expect(totals.getByText('Diezmos de la quincena')).toBeVisible();
  await expect(totals.getByText('Saldo anterior del fondo General')).toBeVisible();
  await expect(fortnight).toHaveText('$0');
  await expect(previous).toHaveText('$0');
  await expect(totals.getByText('En todas las cuentas, saldo inicial')).toBeVisible();

  await saveTithe(form, 'Familia Ríos Prueba', '120000');
  await expect(fortnight).toHaveText('$120.000');
  await saveTithe(form, 'Marta Inventada', '80000');
  await expect(fortnight).toHaveText('$200.000');
  await form.getByRole('radio', { name: /^Nequi del tesorero/ }).check({ force: true });
  await saveTithe(form, 'Familia Ríos Prueba', '50000');
  await expect(fortnight).toHaveText('$250.000');
  await expect(totals.getByText('Sobres $200.000 · transferencias $50.000')).toBeVisible();
  await expect(previous).toHaveText('$0');
  await expectNoSidewaysScroll(page);
  await totals.scrollIntoViewIfNeeded();
  await bothThemes(page, (file) => testInfo.outputPath(file), 'totales-ingreso');

  await page.goto('/conciliacion');
  await closeMeeting(page, church.treasurer);
  await page.goto('/libro');
  form = await openRecord(page, 'Ingreso');
  await pickFund(form, 'Diezmo');
  await expect(previous).toHaveText('$225.000');
  await expect(totals.getByText(/En todas las cuentas, al cerrar «Quincena del \d{1,2}-[a-z]{3}-\d{4}»$/)).toBeVisible();
  await expect(fortnight).toHaveText('$0');
});
