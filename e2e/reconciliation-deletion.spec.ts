import { expect, test } from '@playwright/test';
import { showPart } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { entryLine, openRecord, pickFund, save } from './ledger-page';
import { goTo } from './navigation';
import { attemptTag, registerChurch, signInAndAccept } from './own-church';

test('borrar una conciliación abierta: se va lo anotado, el Libro queda igual y se abre otra desde cero', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Borrado', 'Rosa Borrado', attemptTag(testInfo));
  await signInAndAccept(page, church);

  await page.goto('/libro');
  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('60000');
  await pickFund(income, 'Ofrenda');
  await save(income, 'Ingreso');
  await expect(entryLine(page, '$60.000').first()).toBeVisible();

  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const counted = page.getByRole('region', { name: 'Efectivo contado' });
  await showPart(page, 'Efectivo contado');
  await counted.getByLabel('Billetes contados').pressSequentially('60000');
  await counted.getByRole('button', { name: 'Guardar efectivo contado' }).click();
  await expect(counted.getByTestId('counted-cash-amount')).toHaveText('$60.000');

  const distribution = page.getByRole('region', { name: 'Reparto', exact: true });
  const concept = distribution.getByRole('group', { name: /^Nómina/ }).getByLabel('Concepto de Nómina');
  await expect(concept).toBeEnabled();
  await concept.fill('Persona inventada');
  await expect(distribution.getByRole('status').filter({ hasText: 'Guardado' })).toBeVisible();

  await page.reload();
  await expect(concept).toHaveValue('Persona inventada');
  await page.getByRole('button', { name: 'Borrar conciliación' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Borrar conciliación' });
  await expect(dialog).toContainText('Se pierden el efectivo contado, la plata real, el reparto y los presentes.');
  await expect(dialog).toContainText('Los movimientos del Libro se conservan y siguen pendientes.');
  await expectNoSidewaysScroll(page);
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toBeHidden();
  await expect(concept).toHaveValue('Persona inventada');

  await page.getByRole('button', { name: 'Borrar conciliación' }).click();
  await dialog.getByRole('button', { name: 'Borrar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sin conciliación en curso' })).toBeVisible();
  await expect(page.getByText(/esa conciliación ya se cerró/)).toHaveCount(0);

  await page.goto('/libro?estado=pendiente');
  await expect(entryLine(page, '$60.000').first()).toBeVisible();

  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  await expect(concept).toBeEnabled();
  await expect(concept).toHaveValue('');
  await showPart(page, 'Efectivo contado');
  await expect(counted.getByTestId('counted-cash-status')).toHaveText('Anote el efectivo contado');

  await goTo(page, 'Bitácora');
  const noted = page.getByRole('main').getByRole('listitem').or(page.getByRole('row')).filter({ hasText: 'borró una conciliación' });
  await expect(noted).toHaveCount(1);
  await expect(noted).toContainText('Quincena del');
  await expect(page.getByRole('main')).not.toContainText('Ya no existe');
});
