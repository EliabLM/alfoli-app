import { expect, test } from '@playwright/test';
import { fortnightName, fortnightOf } from '../src/domain/reconciliation';
import { localDate } from '../src/domain/time';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';
import { entryLine, pickFund, save } from './ledger-page';

test('cerrar una conciliación: the treasurer opens it, marks who was present and closes it; its entries are no longer edited', async ({
  page,
}, testInfo) => {
  const church = registerChurch('Conciliación', 'Rosa Conciliación', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  const concept = 'Ofrenda del culto del jueves';
  await signInAndAccept(page, church);

  // A new church starts with an empty book.
  await page.goto('/libro');
  await expect(page.getByRole('heading', { name: 'El libro está vacío' })).toBeVisible();
  await expect(page.getByText('Todavía no hay conciliaciones.')).toBeVisible();

  // A pending entry with a date after the fortnight: the meeting takes it all the same (ADR 0002).
  await page.getByRole('button', { name: 'Registrar un movimiento' }).click();
  const form = page.getByRole('dialog', { name: /^Registrar (movimiento|ingreso)$/ });
  await form.getByLabel('Monto').pressSequentially('250000');
  await pickFund(form, 'Ofrendas');
  await form.getByLabel('Concepto').fill(concept);
  await save(form, 'Ingreso');
  const row = entryLine(page, concept);
  await expect(row).toContainText('Pendiente');
  await expect(row.getByRole('link', { name: 'Editar' })).toBeVisible();

  // Open: named after the last 15th or end of month passed today.
  await goTo(page, 'Conciliar');
  await expect(page.getByRole('heading', { name: 'Conciliación', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const fortnight = fortnightName(fortnightOf(localDate(new Date())));
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await expect(open.getByRole('heading', { name: new RegExp(fortnight, 'i') })).toBeVisible();
  await expect(open.getByRole('row').filter({ hasText: concept })).toContainText('$250.000');
  await expect(page.getByRole('button', { name: 'Abrir conciliación' })).toHaveCount(0);

  // Without anyone present it does not close.
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  let dialog = page.getByRole('alertdialog', { name: 'Cerrar conciliación' });
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Falta marcar quiénes estuvieron presentes');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();

  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  dialog = page.getByRole('alertdialog', { name: 'Cerrar conciliación' });
  // One pending entry: the whole sentence in singular (issue #74).
  await expect(dialog).toContainText('El movimiento pendiente queda conciliado: ya no se edita ni se borra, solo se anula.');
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();

  // The closed one is listed with its minutes; a new one can be opened.
  await expect(page.getByRole('region', { name: /conciliación abierta/i })).toHaveCount(0);
  const closed = page.getByRole('region', { name: 'Conciliaciones cerradas' });
  const minutes = closed.getByRole('listitem').first();
  await expect(minutes).toContainText(new RegExp(fortnight, 'i'));
  await expect(minutes).toContainText(church.treasurer);
  await expect(minutes).toContainText('1 movimiento');
  await expect(page.getByRole('button', { name: 'Abrir conciliación' })).toBeVisible();

  // Fits the screen: no sideways scroll on a phone or a laptop.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  // In the book it is reconciled and cannot be edited any more.
  await page.goto('/libro');
  await expect(page.getByText(new RegExp(`Última conciliación: ${fortnight}, cerrada el `, 'i'))).toBeVisible();
  const reconciled = entryLine(page, concept);
  await expect(reconciled).toContainText('Conciliado');
  await expect(reconciled.getByRole('link', { name: 'Editar' })).toHaveCount(0);
});
