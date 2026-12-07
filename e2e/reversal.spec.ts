import { expect, test, type Page } from '@playwright/test';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';
import { entryLine, isPhone, openRecord, pickFund, save } from './ledger-page';

async function recordOffering(page: Page, concept: string, date?: string) {
  const form = await openRecord(page, 'Ingreso');
  await form.getByLabel('Monto').pressSequentially('250000');
  await pickFund(form, 'Ofrendas');
  await form.getByLabel('Concepto').fill(concept);
  if (date) await form.getByLabel('Fecha').fill(date);
  await save(form, 'Ingreso');
}

async function openReconciliation(page: Page) {
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  return page.getByRole('region', { name: /conciliación abierta/i });
}

async function noSidewaysScroll(page: Page, shot?: string) {
  if (shot && process.env.SHOTS_DIR) {
    await page.screenshot({ path: `${process.env.SHOTS_DIR}/${shot}-${isPhone(page) ? 'celular' : 'laptop'}.png`, fullPage: true });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

test('anular un movimiento conciliado: with its reason, the original stays and the next reconciliation takes the reversal', async ({
  page,
}, testInfo) => {
  // Two reconciliations and a new church: more than one flow.
  test.slow();
  const church = registerChurch('Anulación', 'Clara Anulación', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  const concept = 'Ofrenda repetida del jueves';
  const reason = 'Se registró dos veces.';
  await signInAndAccept(page, church);
  await page.goto('/libro');
  await recordOffering(page, concept);

  const first = await openReconciliation(page);
  await first.getByRole('checkbox', { name: church.treasurer }).check();
  await first.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(page.getByRole('region', { name: /conciliación abierta/i })).toHaveCount(0);

  // A reconciled entry is not edited: it is reversed, with a reason.
  await page.goto('/libro');
  const original = entryLine(page, concept).filter({ hasNotText: 'Anulación:' });
  await expect(original).toContainText('Conciliado');
  await expect(original.getByRole('link', { name: 'Editar' })).toHaveCount(0);
  await original.getByRole('link', { name: `Anular ${concept}` }).click();
  await expect(page.getByRole('heading', { name: 'Anular movimiento' })).toBeVisible();
  await noSidewaysScroll(page);
  await page.getByRole('button', { name: 'Anular movimiento' }).click();
  await expect(page.getByText('Escriba el motivo de la anulación.')).toBeVisible();
  await page.getByLabel('Motivo').fill(reason);
  await noSidewaysScroll(page, 'anular');
  await page.getByRole('button', { name: 'Anular movimiento' }).click();

  // The original stays, marked; the inverse movement is pending and the balances are as if it never was.
  await expect(page.getByRole('heading', { name: 'Libro', exact: true })).toBeVisible();
  await expect(original).toContainText('Anulado');
  await expect(original.getByRole('link', { name: 'Anular' })).toHaveCount(0);
  const reversal = entryLine(page, `Anulación: ${concept}`);
  await expect(reversal).toContainText('Pendiente');
  await expect(reversal).toContainText(reason);
  await expect(reversal).toContainText('$250.000');
  // The balance of the book after the reversal.
  await expect(reversal).toContainText(isPhone(page) ? 'Saldo $0' : '$0');
  await noSidewaysScroll(page, 'libro');

  // A forgotten movement keeps its real date, of a fortnight already reconciled (story 39).
  const forgotten = 'Ofrenda olvidada';
  await recordOffering(page, forgotten, '2026-01-10');

  const next = await openReconciliation(page);
  await expect(next.getByRole('row').filter({ hasText: `Anulación: ${concept}` })).toContainText('-$250.000');
  await expect(next.getByRole('row').filter({ hasText: forgotten })).toContainText('10-ene-2026');
  await noSidewaysScroll(page);

  await page.goto('/bitacora');
  await expect(page.getByText(/anuló un ingreso/i).filter({ visible: true })).toBeVisible();
});

test('an entry that cannot be reversed sends back to the book', async ({ page }, testInfo) => {
  const church = registerChurch('Sin anular', 'Clara Anulación', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await page.goto('/libro/8f2d3c9e-0000-4000-8000-000000000000/anular');
  await expect(page).toHaveURL(/\/libro$/);
});
