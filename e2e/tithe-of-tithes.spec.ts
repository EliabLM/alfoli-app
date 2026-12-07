import { expect, test } from '@playwright/test';
import { addMember, countEnvelope } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { entryLine } from './ledger-page';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

test('diezmo de diezmos: the 10 % is proposed, adjusted and recorded when the reconciliation closes', async ({ page }, testInfo) => {
  const church = registerChurch('Diezmo de diezmos', 'Rosa Décima', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await addMember(page, 'Familia Ríos Prueba');

  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const envelopes = page.getByRole('region', { name: 'Sobres' });
  const tithe = page.getByRole('region', { name: 'Diezmo de diezmos' });
  const amount = tithe.getByLabel('Monto a trasladar');
  await expect(tithe.getByTestId('tithe-proposal')).toHaveText('$0');

  // The proposal follows the count: 10 % truncated to the peso.
  await countEnvelope(envelopes, 'Familia Ríos Prueba', '123456');
  await expect(tithe.getByTestId('tithes-total')).toHaveText('$123.456');
  await expect(tithe.getByTestId('tithe-proposal')).toHaveText('$12.345');
  await expect(amount).toHaveValue('12.345');

  await amount.fill('');
  await amount.pressSequentially('10000');
  await tithe.getByRole('button', { name: 'Guardar monto' }).click();
  await expect(tithe.getByRole('status')).toHaveText('Guardado');
  await expect(tithe.getByText('Cambiado a mano: la propuesta es $12.345.')).toBeVisible();

  // What was chosen is still there on coming back.
  await page.reload();
  await expect(amount).toHaveValue('10.000');
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('diezmo-de-diezmos.png'), fullPage: true });

  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Cerrar conciliación' });
  await expect(dialog).toContainText('Se trasladan $10.000 al Diezmo de diezmos.');
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();

  await expect(tithe).toHaveCount(0);
  const minutes = page.getByRole('region', { name: 'Conciliaciones cerradas' }).getByRole('listitem').first();
  await expect(minutes).toContainText('Traslado al Diezmo de diezmos: $10.000');
  await expectNoSidewaysScroll(page);

  await page.goto('/libro');
  const transfer = entryLine(page, 'Traslado al Diezmo de diezmos');
  await expect(transfer).toContainText('$10.000');
  await expect(transfer).toContainText('Conciliado');
});
