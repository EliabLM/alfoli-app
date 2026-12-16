import { expect, test, type Page } from '@playwright/test';
import { addMember, showPart } from './count-page';
import { entryLine, isPhone, openAccountTransfer, openRecord, pickAccount, pickFund, save } from './ledger-page';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { bothThemes } from './offline';
import { attemptTag, enterAsNewPastor, registerChurch, signInAndAccept } from './own-church';
import { openWithProposal } from './open-reconciliation';

type Income = { kind: 'Diezmo' | 'Ofrenda'; amount: string; account: 'Efectivo' | 'Nequi del tesorero'; member?: string; shown: string };

async function recordIncome(page: Page, { kind, amount, account, member, shown }: Income) {
  const form = await openRecord(page, 'Ingreso');
  await pickFund(form, kind);
  if (member) {
    await form.getByLabel('Miembro que diezma').fill(member.slice(0, 5));
    await form.getByRole('option', { name: new RegExp(member) }).click();
  } else if (kind === 'Diezmo') {
    await form.getByRole('checkbox', { name: 'Anónimo' }).check();
  }
  await form.getByLabel('Monto').pressSequentially(amount);
  await pickAccount(form, account);
  if (kind === 'Diezmo') {
    await form.getByRole('button', { name: 'Guardar ingreso' }).click();
    await expect(form.getByRole('status')).toHaveText(/Ingreso guardado/);
    await form.getByRole('button', { name: 'Cerrar sin guardar' }).click();
    await expect(form).toHaveCount(0);
  } else {
    await save(form, 'Ingreso');
  }
  await expect(entryLine(page, shown).first()).toBeVisible();
}

async function comeBackTo(page: Page) {
  await page.bringToFront();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

const block = (page: Page) => page.getByRole('region', { name: 'Lo que trae el libro' });
const row = (page: Page, name: string) => block(page).getByRole('listitem').filter({ hasText: new RegExp(`^${name}`) });

test('lo que trae el libro: lo registrado en el Libro sale por grupos, se despliega y se pone al día al volver', async ({ page, context }, testInfo) => {
  test.slow();
  const tag = attemptTag(testInfo);
  const church = registerChurch('Resumen del libro', 'Rosa Resumen', tag);
  const member = `Marta Inventada ${tag}`;
  await signInAndAccept(page, church);
  await addMember(page, member);

  await page.goto('/libro');
  await recordIncome(page, { kind: 'Diezmo', amount: '300000', account: 'Efectivo', member, shown: '$300.000' });
  await recordIncome(page, { kind: 'Diezmo', amount: '50000', account: 'Efectivo', shown: '$50.000' });
  await recordIncome(page, { kind: 'Diezmo', amount: '120000', account: 'Nequi del tesorero', member, shown: '$120.000' });
  await recordIncome(page, { kind: 'Ofrenda', amount: '60000', account: 'Efectivo', shown: '$60.000' });
  await recordIncome(page, { kind: 'Ofrenda', amount: '45000', account: 'Nequi del tesorero', shown: '$45.000' });
  const expense = await openRecord(page, 'Gasto');
  await expense.getByLabel('Monto').pressSequentially('40000');
  await expense.getByLabel('Ministerio').selectOption({ label: 'Administración' });
  await expense.getByLabel('Concepto').fill('Aseo inventado');
  await save(expense, 'Gasto');
  await expect(entryLine(page, 'Aseo inventado')).toBeVisible();

  await goTo(page, 'Conciliar');
  await openWithProposal(page);

  await expect(row(page, 'Diezmos en efectivo')).toContainText(/2 movimientos.*\$350\.000/);
  await expect(row(page, 'Diezmos en transferencia')).toContainText(/1 movimiento.*\$120\.000/);
  await expect(row(page, 'Diezmo total')).toContainText(/3 movimientos.*\$470\.000/);
  await expect(row(page, 'Ofrendas en efectivo')).toContainText(/1 movimiento.*\$60\.000/);
  await expect(row(page, 'Ofrendas en transferencia')).toContainText(/1 movimiento.*\$45\.000/);
  await expect(row(page, 'Ofrenda total')).toContainText(/2 movimientos.*\$105\.000/);
  await expect(row(page, 'Gastos')).toContainText(/1 movimiento.*−\$40\.000/);
  await expect(row(page, 'Otros')).toHaveCount(0);
  await expect(block(page).getByText(member)).toHaveCount(0);

  const tithes = block(page).getByRole('button', { name: /^Diezmos en efectivo/ });
  await expect(tithes).toHaveAttribute('aria-expanded', 'false');
  await tithes.focus();
  await page.keyboard.press('Enter');
  await expect(tithes).toHaveAttribute('aria-expanded', 'true');
  const detail = block(page).getByRole('list', { name: 'Diezmos en efectivo' });
  await expect(detail.getByRole('listitem')).toHaveCount(2);
  await expect(detail.getByRole('listitem').filter({ hasText: member })).toContainText(/Efectivo.*\$300\.000/);
  await expect(detail.getByRole('listitem').filter({ hasText: 'Diezmo anónimo' })).toContainText('$50.000');
  const size = page.viewportSize()!;
  if (isPhone(page)) await page.setViewportSize({ width: 360, height: 740 });
  await expectNoSidewaysScroll(page);
  await block(page).scrollIntoViewIfNeeded();
  await bothThemes(page, (name) => testInfo.outputPath(name), 'lo-que-trae-el-libro');
  await page.setViewportSize(size);

  await showPart(page, 'Efectivo contado');
  const counted = page.getByRole('region', { name: 'Efectivo contado' });
  await counted.getByLabel('Billetes contados').pressSequentially('425000');
  const opened = context.waitForEvent('page');
  await block(page).getByRole('link', { name: /^Ver en el libro/ }).click();
  const book = await opened;
  await expect(book).toHaveURL(/\/libro\?estado=pendiente$/);
  await expect(book.getByRole('button', { name: 'Quitar el filtro Pendientes' })).toBeVisible();

  await recordIncome(book, { kind: 'Ofrenda', amount: '15000', account: 'Efectivo', shown: '$15.000' });
  const transfer = await openAccountTransfer(book);
  await transfer.getByLabel('Monto').pressSequentially('100000');
  await pickAccount(transfer.getByRole('radiogroup', { name: 'Cuenta de origen' }), 'Efectivo');
  await pickAccount(transfer.getByRole('radiogroup', { name: 'Cuenta de destino' }), 'Nequi del tesorero');
  await transfer.getByRole('button', { name: 'Registrar traslado entre cuentas' }).click();
  await expect(transfer).toHaveCount(0);

  await comeBackTo(page);
  await expect(row(page, 'Ofrendas en efectivo')).toContainText(/2 movimientos.*\$75\.000/);
  await expect(row(page, 'Ofrenda total')).toContainText(/3 movimientos.*\$120\.000/);
  await expect(row(page, 'Otros')).toContainText(/1 movimiento.*\$0/);
  await expect(counted.getByLabel('Billetes contados')).toHaveValue('425.000');
  await expect(detail.getByRole('listitem')).toHaveCount(2);

  await book.getByRole('link', { name: 'Editar Aseo inventado' }).click();
  await book.getByRole('button', { name: 'Borrar movimiento' }).click();
  await book.getByRole('alertdialog', { name: 'Borrar movimiento' }).getByRole('button', { name: 'Borrar' }).click();
  await expect(book.getByRole('heading', { name: 'Libro', exact: true })).toBeVisible();
  await book.close();
  await comeBackTo(page);
  await expect(row(page, 'Gastos')).toContainText(/0 movimientos.*\$0/);

  await detail.getByRole('link', { name: `Abrir en el libro: ${member}` }).click();
  const edit = page.getByRole('form', { name: 'Editar movimiento' });
  await edit.getByLabel('Monto').fill('');
  await edit.getByLabel('Monto').pressSequentially('310000');
  await edit.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page).toHaveURL(/\/conciliacion$/);
  await expect(row(page, 'Diezmos en efectivo')).toContainText(/2 movimientos.*\$360\.000/);

  await enterAsNewPastor(page, church);
  await goTo(page, 'Actas');
  await expect(row(page, 'Diezmo total')).toContainText(/3 movimientos.*\$480\.000/);
  await block(page).getByRole('button', { name: /^Otros/ }).click();
  const others = block(page).getByRole('list', { name: 'Otros' });
  await expect(others.getByRole('listitem')).toContainText(/Efectivo → Nequi del tesorero.*\$100\.000/);
  await expect(others.getByRole('link')).toHaveCount(0);
  await expect(block(page).getByRole('link', { name: /^Ver en el libro/ })).toBeVisible();
  await expectNoSidewaysScroll(page);
});
