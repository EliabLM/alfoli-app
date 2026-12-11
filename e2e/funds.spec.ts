import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

/**
 * The screen Fondos (issue 172). Its own church: a fund with an opening
 * balance and its line item would change what the other specs count.
 */

const card = (page: Page, name: string) => page.getByRole('listitem', { name, exact: true });
const toast = (page: Page) => page.getByRole('status');
const link = (page: Page, name: string, balance: string) =>
  page.getByRole('link', { name: `${name}: saldo ${balance}. Abrir su libro`, exact: true });

async function createFund(page: Page, name: string, openingBalance = '') {
  await page.getByRole('button', { name: 'Crear fondo' }).click();
  const dialog = page.getByRole('dialog', { name: 'Crear fondo' });
  await dialog.getByLabel('Nombre').fill(name);
  if (openingBalance) await dialog.getByLabel(/Saldo inicial \(opcional\)/).fill(openingBalance);
  await dialog.getByRole('button', { name: 'Crear fondo' }).click();
}

test('the treasurer creates funds with and without money, renames, deactivates and reactivates one', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Fondos', 'Rosa Fondos', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);

  await goTo(page, 'Fondos');
  await expect(page.getByRole('heading', { level: 1, name: 'Fondos' })).toBeVisible();
  await expect(card(page, 'Diezmo de diezmos')).toContainText('Recibe el 10 % de los diezmos');
  await expect(card(page, 'General')).toHaveCount(0);
  await expect(page.getByText('Por ahora la iglesia solo tiene el Diezmo de diezmos.', { exact: false })).toBeVisible();

  // With what it had on paper.
  await createFund(page, 'Misiones', '200000');
  await expect(toast(page)).toContainText('Se creó el fondo «Misiones» y su rubro de traslado. Saldrá en el próximo reparto.');
  await expect(link(page, 'Misiones', '$200.000')).toContainText('Entró $200.000 · Saldo inicial');
  // Without.
  await createFund(page, 'Ayuda');
  await expect(link(page, 'Ayuda', '$0')).toContainText('Sin movimientos todavía');
  await expect(page.getByText('3 fondos apartados')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('fondos.png'), fullPage: true });

  await card(page, 'Ayuda').getByRole('button', { name: 'Renombrar' }).click();
  await card(page, 'Ayuda').getByLabel('Nuevo nombre').fill('Ayuda social');
  await card(page, 'Ayuda').getByRole('button', { name: 'Guardar' }).click();
  await expect(link(page, 'Ayuda social', '$0')).toBeVisible();

  // With money it is not deactivated.
  await card(page, 'Misiones').getByRole('button', { name: 'Desactivar' }).click();
  await expect(card(page, 'Misiones').getByRole('alert')).toContainText('No se puede desactivar: el fondo tiene $200.000.');

  // With nothing, it asks and goes to the deactivated ones; from there it comes back.
  await card(page, 'Ayuda social').getByRole('button', { name: 'Desactivar' }).click();
  await expect(card(page, 'Ayuda social')).toContainText('¿Desactivar «Ayuda social»?');
  await card(page, 'Ayuda social').getByRole('button', { name: 'Desactivar' }).click();
  await expect(toast(page)).toContainText('Se desactivó «Ayuda social» y su rubro de traslado.');
  await page.getByRole('button', { name: 'Desactivados (1)' }).click();
  await expect(card(page, 'Ayuda social')).toContainText('$0 · Desactivado el');
  await page.screenshot({ path: testInfo.outputPath('fondos-desactivados.png'), fullPage: true });
  await card(page, 'Ayuda social').getByRole('button', { name: 'Reactivar' }).click();
  await expect(toast(page)).toContainText('Se reactivó «Ayuda social» y su rubro de traslado');
  await expect(link(page, 'Ayuda social', '$0')).toBeVisible();

  // The card opens the ledger of the fund, with the opening balance as its first entry.
  await link(page, 'Misiones', '$200.000').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Misiones' })).toBeVisible();
  await expect(page.getByRole('listitem', { name: 'Saldo inicial', exact: true })).toContainText('Entra $200.000');

  // The line item of each fund is in the catalog, for the distribution.
  await goTo(page, 'Rubros');
  await expect(page.getByRole('listitem').filter({ hasText: 'Misiones' })).toBeVisible();
});

test('a repeated fund name shows why it was not created', async ({ page }, testInfo) => {
  const church = registerChurch('Repetidos', 'Rosa Repetidos', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await page.goto('/fondos');

  await createFund(page, 'diezmo de diezmos');

  await expect(page.getByRole('dialog', { name: 'Crear fondo' }).getByRole('alert')).toHaveText('Ya hay un fondo con ese nombre. Use otro.');
});
