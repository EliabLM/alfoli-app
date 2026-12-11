import { expect, test, type Page } from '@playwright/test';
import { showPart } from './count-page';
import { expectContentToFit, expectNoSidewaysScroll } from './layout';
import { registerChurch, signInAndAccept } from './own-church';

/** Issue 183: the block Saldos of the home page. Its own church: it loads opening balances. */

/** Light and dark, for the pull request. */
async function bothThemes(page: Page, path: (name: string) => string, name: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: path(`${name}-${colorScheme}.png`), fullPage: true });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

test('saldos: a new church reads its opening balances and opens the Libro, a fund and Fondos', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Saldos', 'Rosa Saldos', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);

  await page.goto('/conciliacion');
  await page.getByRole('button', { name: 'Cargar saldos iniciales' }).click();
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await showPart(page, 'Saldos iniciales');
  const opening = open.getByRole('region', { name: 'Saldos iniciales' });
  const general = opening.getByRole('group', { name: 'General', exact: true });
  await general.getByLabel('Efectivo').pressSequentially('500000');
  await general.getByLabel('Nequi del tesorero').pressSequentially('200000');
  await opening.getByRole('button', { name: 'Guardar saldos iniciales' }).click();
  await expect(opening.getByRole('status')).toHaveText('Guardado');

  await page.goto('/fondos');
  await page.getByRole('button', { name: 'Crear fondo' }).click();
  const dialog = page.getByRole('dialog', { name: 'Crear fondo' });
  await dialog.getByLabel('Nombre').fill('Protemplo');
  await dialog.getByLabel(/Saldo inicial \(opcional\)/).fill('95000');
  await dialog.getByRole('button', { name: 'Crear fondo' }).click();
  await expect(page.getByRole('listitem', { name: 'Protemplo', exact: true })).toBeVisible();

  await page.goto('/');
  const block = page.getByRole('region', { name: 'Saldos' });
  const book = block.getByRole('link', { name: 'Fondo General $700.000. Abrir el libro' });
  await expect(book.getByRole('term')).toHaveText(['Efectivo', 'Nequi del tesorero']);
  await expect(book.getByRole('definition')).toHaveText(['$500.000', '$200.000']);
  await expect(block).toContainText('Con los saldos iniciales que cargó.');
  const funds = block.getByRole('list').getByRole('link');
  await expect(funds).toHaveText(['Diezmo de diezmos$0', 'Protemplo$95.000']);
  await expectNoSidewaysScroll(page);
  await bothThemes(page, (file) => testInfo.outputPath(file), 'inicio-saldos');

  // On a narrow phone the cards of the funds still hold their text.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 740 });
  for (const fund of await funds.all()) await expectContentToFit(fund);
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('inicio-saldos-320.png'), fullPage: true });
  await page.setViewportSize(size);

  await book.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Libro' })).toBeVisible();

  await page.goto('/');
  await funds.filter({ hasText: 'Protemplo' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Protemplo' })).toBeVisible();

  await page.goto('/');
  await block.getByRole('link', { name: 'Ver fondos' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Fondos' })).toBeVisible();
});
