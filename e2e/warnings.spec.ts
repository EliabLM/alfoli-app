import { expect, test } from '@playwright/test';
import { entryLine, openRecord, pickFund, save } from './ledger-page';
import { registerChurch, signInAndAccept } from './own-church';

// The warnings of the Libro are those of its accounts, with the money of the
// fund General (issue 173). A restricted fund no longer warns here: its money
// leaves by an outflow, with its own warning in the book of the fund.

test('avisos al editar: correcting an expense so its account goes below zero shows the warning before going back to the book', async ({
  page,
}, testInfo) => {
  test.slow();
  // A church of its own: the balance of its Efectivo is only what this test records.
  const church = registerChurch('Avisos', 'Rosa Avisos', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await page.goto('/libro');
  const concept = 'Gasto a corregir';

  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('100000');
  await pickFund(income, 'Ofrenda');
  await income.getByLabel('Concepto').fill('Ofrenda para corregir');
  await save(income, 'Ingreso');

  const expense = await openRecord(page, 'Gasto');
  await expense.getByLabel('Monto').pressSequentially('40000');
  await expense.getByLabel('Ministerio').selectOption({ label: 'Administración' });
  await expense.getByLabel('Concepto').fill(concept);
  await save(expense, 'Gasto');
  await expect(page.getByRole('status')).toContainText('Gasto guardado.');
  await expect(page.getByRole('status')).not.toContainText('con avisos');

  await entryLine(page, concept).getByRole('link', { name: 'Editar' }).click();
  const edit = page.getByRole('form', { name: 'Editar movimiento' });
  await edit.getByLabel('Monto').fill('');
  await edit.getByLabel('Monto').pressSequentially('150000');
  await edit.getByRole('button', { name: 'Guardar cambios' }).click();

  // Saved anyway: the warning stays on screen until the treasurer goes back.
  const notice = page.getByRole('status');
  await expect(notice).toContainText('Cambios guardados, con avisos.');
  await expect(notice).toContainText('Este gasto deja «Efectivo» en −$50.000. Revise que la plata salió de esa cuenta.');
  await page.getByRole('link', { name: 'Volver al libro' }).click();

  await expect(page.getByRole('heading', { name: 'Libro', exact: true })).toBeVisible();
  await expect(entryLine(page, concept)).toContainText('$150.000');
  await expect(page.getByRole('alert').filter({ hasText: 'Saldo en negativo.' })).toContainText('Efectivo está en −$50.000');

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
