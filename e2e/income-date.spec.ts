import { expect, test } from '@playwright/test';
import { fortnightOf, proposedIncomeDate } from '../src/domain/reconciliation';
import { dayLabel, localDate } from '../src/domain/time';
import { addMember, countEnvelope } from './count-page';
import { openRecord, pickFund, save } from './ledger-page';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

/** Spec 113, stories 21 to 26: a new income proposes the date of the fortnight, an expense today. */

const HINT = 'Fecha propuesta: la quincena que cerrará la próxima reunión. Puede cambiarla.';

test('fecha propuesta: la quincena en los ingresos y en los sobres, hoy en los gastos', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Fechas', 'Rosa Fechas', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  const today = localDate(new Date());
  const fortnight = fortnightOf(today);
  await signInAndAccept(page, church);
  await addMember(page, 'Familia Ríos Prueba');

  await page.goto('/libro');
  let form = await openRecord(page, 'Gasto');
  await expect(form.getByLabel('Fecha')).toHaveValue(today);
  await expect(form.getByText(HINT)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);

  // With the meeting open, its envelopes and a new income take its fortnight.
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const envelopes = page.getByRole('region', { name: 'Sobres' });
  await countEnvelope(envelopes, 'Familia Ríos Prueba', '120000');
  await expect(envelopes.getByRole('listitem').filter({ hasText: 'Familia Ríos Prueba' })).toContainText(dayLabel(fortnight));

  await page.goto('/libro');
  form = await openRecord(page, 'Ingreso');
  await expect(form.getByLabel('Fecha')).toHaveValue(fortnight);
  await expect(form.getByText(HINT)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('fecha-propuesta.png') });
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);

  await goTo(page, 'Conciliar');
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Conciliaciones cerradas' }).getByRole('link', { name: /Ver acta/ })).toBeVisible();

  // Closed, the next meeting will close the following one.
  const next = proposedIncomeDate(today, null, fortnight);
  await page.goto('/libro');
  form = await openRecord(page, 'Ingreso');
  await expect(form.getByLabel('Fecha')).toHaveValue(next);
  await pickFund(form, 'Ofrendas');
  await form.getByLabel('Monto').fill('50000');
  await save(form, 'Ingreso');
  // In the book under that date: a row of the table on a laptop, an item of the day's list on a phone.
  const row = page.getByRole('row').filter({ hasText: dayLabel(next) });
  const item = page.getByRole('region', { name: dayLabel(next) }).getByRole('listitem');
  await expect(row.or(item).filter({ hasText: '$50.000' })).toBeVisible();
});
