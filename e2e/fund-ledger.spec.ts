import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

/**
 * The ledger of a set-aside fund and its outflows (issue 170). Its own church:
 * an outflow takes money out of a fund, and the balances of the other specs
 * stay as they were.
 */

const form = (page: Page) => page.getByRole('form', { name: /salida/i });
const movement = (page: Page, concept: string) => page.getByRole('listitem', { name: concept, exact: true });
const balance = (page: Page) => page.getByText('Saldo del fondo').locator('..');

async function recordOutflow(page: Page, concept: string, amount: string) {
  await form(page).getByLabel('Concepto').fill(concept);
  await form(page).getByLabel('Monto').fill(amount);
  await form(page).getByRole('button', { name: 'Registrar salida' }).click();
}

test('the treasurer records two outflows of a fund, repeats one and corrects the other', async ({ page }, testInfo) => {
  const church = registerChurch('Salidas', 'Rosa Salidas', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  // «Borrar» asks before deleting; this journey does not delete.
  page.on('dialog', (dialog) => dialog.accept());

  // Until the screen Fondos exists, the ledger of a fund is opened from the catalog.
  await goTo(page, 'Fondos');
  await page.getByRole('link', { name: 'Diezmo de diezmos', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Diezmo de diezmos' })).toBeVisible();
  await expect(page.getByText('Este fondo todavía no tiene movimientos.')).toBeVisible();
  await expect(page.getByText('Aquí solo se registran salidas: la plata del fondo entra por el reparto.')).toBeVisible();

  // The first one leaves the fund below zero: it is saved anyway, with the warning.
  await recordOutflow(page, 'Líder de alabanza: Ana Gómez', '150000');
  await expect(page.getByRole('status')).toContainText('Esta salida deja el fondo «Diezmo de diezmos» en −$150.000.');
  await expect(page.getByText('El fondo quedó en negativo. Revise las salidas.')).toBeVisible();
  await recordOutflow(page, 'Baterista: Luis Pérez', '80000');
  await expect(movement(page, 'Baterista: Luis Pérez')).toContainText('Sale $80.000');

  // «Repetir» copies it dated today, and the amount changes before saving.
  await movement(page, 'Baterista: Luis Pérez').first().getByRole('button', { name: 'Repetir' }).click();
  await expect(form(page).getByLabel('Concepto')).toHaveValue('Baterista: Luis Pérez');
  await expect(form(page).getByLabel('Monto')).toHaveValue('80.000');
  await form(page).getByLabel('Monto').fill('90000');
  await form(page).getByRole('button', { name: 'Registrar salida' }).click();
  await expect(movement(page, 'Baterista: Luis Pérez')).toHaveCount(2);

  // «Corregir» changes the amount of the first one.
  await movement(page, 'Líder de alabanza: Ana Gómez').getByRole('button', { name: 'Corregir' }).click();
  await expect(form(page).getByRole('heading', { name: 'Corregir salida' })).toBeVisible();
  await form(page).getByLabel('Monto').fill('120000');
  await form(page).getByRole('button', { name: 'Guardar cambios' }).click();
  // The fund is still below zero: the warning says so instead of a plain «Se corrigió la salida.».
  await expect(page.getByRole('status')).toContainText('Esta salida deja el fondo «Diezmo de diezmos» en −$290.000.');
  await expect(movement(page, 'Líder de alabanza: Ana Gómez')).toContainText('Sale $120.000');

  await expect(balance(page)).toContainText('−$290.000');
  await expect(page.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Repetir' }) })).toHaveCount(3);
  await expectNoSidewaysScroll(page);

  // The outflows live outside the book.
  await goTo(page, 'Libro');
  await expect(page.getByRole('heading', { level: 1, name: 'Libro' })).toBeVisible();
  await expect(page.getByText('Baterista: Luis Pérez')).toHaveCount(0);
});
