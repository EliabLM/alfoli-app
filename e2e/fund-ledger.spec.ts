import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

const form = (page: Page) => page.getByRole('form', { name: /salida/i });
const movement = (page: Page, concept: string) => page.getByRole('listitem', { name: concept, exact: true });
const balance = (page: Page) => page.getByText('Saldo del fondo').locator('..');

async function recordOutflow(page: Page, concept: string, amount: string) {
  await form(page).getByLabel('Concepto').fill(concept);
  await form(page).getByLabel('Monto').fill(amount);
  await form(page).getByRole('button', { name: 'Registrar salida' }).click();
}

async function answerDeletion(page: Page, row: Locator, concept: string, answer: 'accept' | 'dismiss') {
  const asked = page.waitForEvent('dialog');
  const clicked = row.getByRole('button', { name: 'Borrar' }).click();
  const dialog = await asked;
  expect(dialog.message()).toBe(`¿Borrar la salida «${concept}»? Queda en la bitácora.`);
  await dialog[answer]();
  await clicked;
}

test('the treasurer records outflows of a fund, repeats one, corrects another and deletes one only after confirming', async ({ page }, testInfo) => {
  const church = registerChurch('Salidas', 'Rosa Salidas', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);

  await goTo(page, 'Fondos');
  await page.getByRole('link', { name: 'Diezmo de diezmos: saldo $0. Abrir su libro', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Diezmo de diezmos' })).toBeVisible();
  await expect(page.getByText('Este fondo todavía no tiene movimientos.')).toBeVisible();
  await expect(page.getByText('Aquí solo se registran salidas: la plata del fondo entra por el reparto.')).toBeVisible();

  await recordOutflow(page, 'Líder de alabanza: Ana Gómez', '150000');
  await expect(page.getByRole('status')).toContainText('Esta salida deja el fondo «Diezmo de diezmos» en −$150.000.');
  await expect(page.getByText('El fondo quedó en negativo. Revise las salidas.')).toBeVisible();
  await recordOutflow(page, 'Baterista: Luis Pérez', '80000');
  await expect(movement(page, 'Baterista: Luis Pérez')).toContainText('Sale $80.000');

  await movement(page, 'Baterista: Luis Pérez').first().getByRole('button', { name: 'Repetir' }).click();
  await expect(form(page).getByLabel('Concepto')).toHaveValue('Baterista: Luis Pérez');
  await expect(form(page).getByLabel('Monto')).toHaveValue('80.000');
  await form(page).getByLabel('Monto').fill('90000');
  await form(page).getByRole('button', { name: 'Registrar salida' }).click();
  await expect(movement(page, 'Baterista: Luis Pérez')).toHaveCount(2);

  await movement(page, 'Líder de alabanza: Ana Gómez').getByRole('button', { name: 'Corregir' }).click();
  await expect(form(page).getByRole('heading', { name: 'Corregir salida' })).toBeVisible();
  await form(page).getByLabel('Monto').fill('120000');
  await form(page).getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('status')).toContainText('Esta salida deja el fondo «Diezmo de diezmos» en −$290.000.');
  await expect(movement(page, 'Líder de alabanza: Ana Gómez')).toContainText('Sale $120.000');

  await expect(balance(page)).toContainText('−$290.000');
  await expect(page.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Repetir' }) })).toHaveCount(3);
  await expectNoSidewaysScroll(page);

  await answerDeletion(page, movement(page, 'Líder de alabanza: Ana Gómez'), 'Líder de alabanza: Ana Gómez', 'dismiss');
  const repeated = movement(page, 'Baterista: Luis Pérez').filter({ hasText: 'Sale $90.000' });
  await answerDeletion(page, repeated, 'Baterista: Luis Pérez', 'accept');
  await expect(page.getByRole('status')).toContainText('Se borró la salida.');
  await expect(repeated).toHaveCount(0);
  await page.reload();
  await expect(balance(page)).toContainText('−$200.000');
  await expect(movement(page, 'Líder de alabanza: Ana Gómez')).toContainText('Sale $120.000');
  await expect(movement(page, 'Baterista: Luis Pérez')).toContainText('Sale $80.000');

  await goTo(page, 'Libro');
  await expect(page.getByRole('heading', { level: 1, name: 'Libro' })).toBeVisible();
  await expect(page.getByText('Baterista: Luis Pérez')).toHaveCount(0);
});
