import { execFileSync } from 'node:child_process';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { openRecord, pickFund, save } from './ledger-page';

/**
 * The count inside an open reconciliation. Closing takes every pending entry
 * of the church, so each project and each retry registers a church of its own.
 */
function registerChurch(tag: string) {
  const { password } = TEST_CHURCH.treasurer;
  const church = {
    name: `Iglesia Conteo ${tag}`,
    email: `tesorero-conteo-${tag.replace(/\W+/g, '-')}@ejemplo.test`,
    password,
    treasurer: 'Rosa Conteo',
  };
  execFileSync(
    'pnpm',
    ['-s', 'church:create', '--iglesia', church.name, '--nombre', church.treasurer, '--correo', church.email],
    { env: { ...process.env, TREASURER_PASSWORD: password }, stdio: 'inherit' },
  );
  return church;
}

async function signInAndAccept(page: Page, church: ReturnType<typeof registerChurch>) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(church.email);
  await page.getByLabel('Clave').fill(church.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/privacidad$/);
  await page.getByLabel(/la iglesia es la responsable/i).check();
  await page.getByRole('button', { name: 'Aceptar y continuar' }).click();
  await expect(page.getByRole('heading', { name: church.name })).toBeVisible();
}

async function addMember(page: Page, name: string) {
  await page.goto('/miembros');
  await page.getByRole('button', { name: /^Agregar (el primer )?miembro$/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Agregar miembro' });
  await dialog.getByLabel('Nombre como va en el libro').fill(name);
  await dialog.getByRole('button', { name: 'Agregar miembro' }).click();
  await expect(page.getByRole('status')).toHaveText(/Miembro agregado/);
}

async function countEnvelope(envelopes: Locator, member: string, amount: string) {
  await envelopes.getByLabel('Miembro que diezma').fill(member.slice(0, 5));
  await envelopes.getByRole('button', { name: new RegExp(member) }).click();
  await envelopes.getByLabel('Monto').pressSequentially(amount);
  await envelopes.getByRole('button', { name: 'Guardar sobre' }).click();
  await expect(envelopes.getByRole('listitem').filter({ hasText: member })).toBeVisible();
  // Ready for the next envelope.
  await expect(envelopes.getByLabel('Monto')).toHaveValue('');
  await expect(envelopes.getByLabel('Miembro que diezma')).toHaveValue('');
}

test('conteo: envelopes, loose cash, transfers and distribution go into the open reconciliation', async ({ page }, testInfo) => {
  const church = registerChurch(`${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await addMember(page, 'Familia Ríos Prueba');
  await addMember(page, 'Marta Inventada');

  // A transfer recorded before the meeting.
  await page.goto('/libro');
  const form = await openRecord(page, 'Ingreso');
  await form.getByLabel('Monto').pressSequentially('200000');
  await pickFund(form, 'Ofrendas');
  await form.getByRole('radio', { name: 'Transferencia' }).check({ force: true });
  await save(form, 'Ingreso');

  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const transfers = page.getByRole('region', { name: 'Transferencias' });
  await expect(transfers.getByTestId('transfers-total')).toHaveText('$200.000');

  const envelopes = page.getByRole('region', { name: 'Sobres' });
  await countEnvelope(envelopes, 'Familia Ríos Prueba', '120000');
  await countEnvelope(envelopes, 'Marta Inventada', '50000');
  await expect(envelopes.getByTestId('envelopes-total')).toHaveText('$170.000');

  const loose = page.getByRole('region', { name: 'Efectivo suelto' });
  await loose.getByLabel('Monto').pressSequentially('300000');
  await loose.getByRole('button', { name: 'Guardar efectivo suelto' }).click();
  await expect(loose.getByTestId('loose-cash-total')).toHaveText('$300.000');
  // Counted again: it corrects the same amount.
  await loose.getByLabel('Monto').fill('');
  await loose.getByLabel('Monto').pressSequentially('350000');
  await loose.getByRole('button', { name: 'Corregir efectivo suelto' }).click();
  await expect(loose.getByTestId('loose-cash-total')).toHaveText('$350.000');

  const distribution = page.getByRole('region', { name: 'Reparto y gastos' });
  await distribution.getByRole('button', { name: 'Registrar gasto' }).click();
  const expense = page.getByRole('dialog', { name: /^Registrar (movimiento|gasto)$/ });
  await expense.getByLabel('Monto').pressSequentially('80000');
  await pickFund(expense, 'Ofrendas');
  await expense.getByLabel('Ministerio').selectOption({ label: 'Administración' });
  await expense.getByLabel('Concepto').fill('Aseo del templo');
  await save(expense, 'Gasto');
  await expect(distribution.getByRole('listitem').filter({ hasText: 'Aseo del templo' })).toContainText('$80.000');

  // The transfers total is still what was recorded before the meeting.
  await expect(transfers.getByTestId('transfers-total')).toHaveText('$200.000');
  await expect(page.getByRole('heading', { name: '5 movimientos pendientes' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('conteo.png'), fullPage: true });

  // An envelope is corrected in its own screen, which comes back to the meeting.
  await envelopes.getByRole('link', { name: 'Corregir el sobre de Marta Inventada' }).click();
  await expect(page.getByRole('heading', { name: 'Editar movimiento' })).toBeVisible();
  await page.getByLabel('Monto').fill('');
  await page.getByLabel('Monto').pressSequentially('60000');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page).toHaveURL(/\/conciliacion$/);
  await expect(envelopes.getByTestId('envelopes-total')).toHaveText('$180.000');

  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();

  await expect(envelopes).toHaveCount(0);
  const closed = page.getByRole('region', { name: 'Conciliaciones cerradas' });
  await expect(closed.getByRole('listitem').first()).toContainText('5 movimientos');
});
