import { expect, test } from '@playwright/test';
import { addMember, countEnvelope } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { entryLine } from './ledger-page';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

// Invented figures: never those of a church.

test('diezmo de diezmos: the first line of the distribution proposes the 10 %, follows the count and is what gets recorded', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Diezmo de diezmos', 'Rosa Décima', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await addMember(page, 'Familia Ríos Prueba');

  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const envelopes = page.getByRole('region', { name: 'Sobres' });
  const distribution = page.getByRole('region', { name: 'Reparto', exact: true });
  const line = distribution.getByRole('group', { name: 'Diezmo de diezmos', exact: true });
  const amount = line.getByLabel('Monto de Diezmo de diezmos en Efectivo');
  await expect(distribution.getByRole('group').first()).toHaveAccessibleName('Diezmo de diezmos');
  await expect(amount).toHaveValue('');
  // It lives only there: the count has no block of its own for it.
  await expect(page.getByRole('region', { name: 'Diezmo de diezmos' })).toHaveCount(0);

  // The proposal follows the count: 10 % truncated to thousands.
  await countEnvelope(envelopes, 'Familia Ríos Prueba', '1234567');
  await expect(line).toContainText('Propuesto: 10 % de los diezmos ($1.234.567), truncado a miles.');
  await expect(amount).toHaveValue('123.000');
  await expect(line.getByRole('button', { name: /^Usar / })).toHaveCount(0);

  await amount.fill('');
  await amount.pressSequentially('100000');
  await expect(line.getByRole('button', { name: 'Usar $123.000' })).toBeVisible();
  await expect(distribution.getByRole('status').filter({ hasText: 'Guardado' })).toHaveText('Guardado · la conciliación sigue abierta');

  // What was chosen is still there on coming back.
  await page.reload();
  await expect(amount).toHaveValue('100.000');
  await expect(line.getByRole('button', { name: 'Usar $123.000' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('diezmo-de-diezmos.png'), fullPage: true });

  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();

  await expect(distribution).toHaveCount(0);
  const closed = page.getByRole('region', { name: 'Conciliaciones cerradas' }).getByRole('listitem').first();
  await expect(closed).toContainText('Traslado al Diezmo de diezmos: $100.000');
  await expectNoSidewaysScroll(page);

  await page.goto('/libro');
  const transfer = entryLine(page, 'Diezmo de diezmos').filter({ hasText: '$100.000' });
  await expect(transfer).toContainText('Conciliado');
});
