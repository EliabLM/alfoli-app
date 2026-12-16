import { expect, test } from '@playwright/test';
import { addMember } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { entryLine, recordInTheBook } from './ledger-page';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';
import { latestClosed } from './closed-list';
import { openWithProposal } from './open-reconciliation';

test('diezmo de diezmos: the first line of the distribution proposes the 10 %, follows the book and is what gets recorded', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Diezmo de diezmos', 'Rosa Décima', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await addMember(page, 'Familia Ríos Prueba');

  await goTo(page, 'Conciliar');
  await openWithProposal(page);
  const distribution = page.getByRole('region', { name: 'Reparto', exact: true });
  const line = distribution.getByRole('group', { name: 'Diezmo de diezmos', exact: true });
  const amount = line.getByLabel('Monto de Diezmo de diezmos en Efectivo');
  await expect(distribution.getByRole('group').first()).toHaveAccessibleName('Diezmo de diezmos');
  await expect(amount).toHaveValue('');
  await expect(page.getByRole('region', { name: 'Diezmo de diezmos' })).toHaveCount(0);

  await recordInTheBook(page, { kind: 'Diezmo', amount: '1234567', member: 'Familia Ríos Prueba' });
  await goTo(page, 'Conciliar');
  await expect(line).toContainText('Propuesto: 10 % de los diezmos ($1.234.567), truncado a miles.');
  await expect(amount).toHaveValue('123.000');
  await expect(line.getByRole('button', { name: /^Usar / })).toHaveCount(0);

  await amount.fill('');
  await amount.pressSequentially('100000');
  await expect(line.getByRole('button', { name: 'Usar $123.000' })).toBeVisible();
  await expect(distribution.getByRole('status').filter({ hasText: 'Guardado' })).toHaveText('Guardado · la conciliación sigue abierta');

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
  await latestClosed(page).getByRole('link', { name: /^Ver acta/ }).click();
  await expect(page.getByRole('region', { name: 'Reparto' })).toContainText('$100.000');
  await expectNoSidewaysScroll(page);

  await page.goto('/libro');
  const transfer = entryLine(page, 'Diezmo de diezmos').filter({ hasText: '$100.000' });
  await expect(transfer).toContainText('Conciliado');
});
