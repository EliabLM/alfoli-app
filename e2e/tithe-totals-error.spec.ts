import { expect, test, type Locator } from '@playwright/test';
import { addMember } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { openRecord, pickFund, recordInTheBook } from './ledger-page';
import { bothThemes, cutAfterSaving } from './offline';
import { registerChurch, signInAndAccept } from './own-church';

const totalsOf = (scope: Locator) => scope.getByRole('region', { name: 'Totales de diezmos' });

test('totales de diezmos sin conexión: says they did not load, and retrying brings them back', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('SinTotales', 'Rosa Sin Red', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  for (const name of ['Familia Ríos Prueba', 'Marta Inventada']) await addMember(page, name);
  await recordInTheBook(page, { kind: 'Diezmo', amount: '200000', member: 'Marta Inventada' });

  const form = await openRecord(page, 'Ingreso');
  await pickFund(form, 'Diezmo');
  await expect(totalsOf(form).getByTestId('fortnight-tithes')).toHaveText('$200.000');
  const restore = await cutAfterSaving(page);
  await form.getByRole('radio', { name: /^Nequi del tesorero/ }).check({ force: true });
  await form.getByLabel('Miembro que diezma').fill('rios');
  await form.getByRole('option', { name: /Familia Ríos Prueba/ }).click();
  await form.getByLabel('Monto').pressSequentially('50000');
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();

  await expect(form.getByText('No pudimos cargar los totales de diezmos')).toBeVisible();
  await expect(totalsOf(form).getByTestId('fortnight-tithes')).toHaveCount(0);
  await expect(totalsOf(form).getByTestId('previous-tithes-balance')).toHaveCount(0);
  await expect(form.getByRole('button', { name: 'Guardar ingreso' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await totalsOf(form).scrollIntoViewIfNeeded();
  await bothThemes(page, (file) => testInfo.outputPath(file), 'no-cargo-ingreso');

  await restore();
  await form.getByRole('button', { name: 'Intentar de nuevo' }).click();
  await expect(totalsOf(form).getByTestId('fortnight-tithes')).toHaveText('$250.000');
  await expect(form.getByText('No pudimos cargar los totales de diezmos')).toHaveCount(0);
});
