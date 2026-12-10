import { expect, test, type Page } from '@playwright/test';
import { expectContentToFit, expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

/** Issue 182: the home page (Inicio) and its block Para la próxima reunión. */

/** Light and dark, for the pull request. */
async function bothThemes(page: Page, path: (name: string) => string, name: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: path(`${name}-${colorScheme}.png`), fullPage: true });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

test('para la próxima reunión: from the first step to a reconciliation in course', async ({ page }, testInfo) => {
  test.slow();
  const shot = (file: string) => testInfo.outputPath(file);
  const church = registerChurch('Inicio', 'Rosa Inicio', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);

  // A new church: the next step, and the template is no longer here.
  const block = page.getByRole('region', { name: 'Para la próxima reunión' });
  await expect(block).toContainText('Registre los diezmos de la quincena y haga el primer conteo.');
  await expect(block.getByRole('link')).toHaveText(['Registrar diezmo', 'Empezar conteo']);
  await expect(page.getByRole('link', { name: 'Descargar plantilla de autorización' })).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await bothThemes(page, shot, 'inicio-nueva');

  // «Registrar diezmo» opens the book with the panel on the tithes fund.
  await block.getByRole('link', { name: 'Registrar diezmo' }).click();
  const form = page.getByRole('dialog', { name: /^Registrar (movimiento|ingreso)$/ });
  await expect(form.getByRole('radio', { name: 'Diezmos', exact: true })).toBeChecked();
  await form.getByRole('checkbox', { name: 'Anónimo' }).check({ force: true });
  await form.getByLabel('Monto').fill('85000');
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Ingreso guardado.' })).toBeVisible();
  // The address is read once: reloading the book does not open the panel again.
  await expect(page).toHaveURL(/\/libro$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Libro', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await goTo(page, 'Inicio');
  await expect(block.getByRole('definition')).toHaveText(['$85.000', '$0', '$85.000']);
  await expect(block).toContainText('1 diezmo registrado, aún sin conciliar.');
  await bothThemes(page, shot, 'inicio-pendientes');

  // «Empezar conteo» goes to the reconciliation; once open, the home page offers to go on.
  await block.getByRole('link', { name: 'Empezar conteo' }).click();
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  await expect(page.getByRole('region', { name: /conciliación abierta/i })).toBeVisible();
  await goTo(page, 'Inicio');
  await expect(block).toContainText(/Conciliación en curso: quincena del \d+ de [a-z]+/);
  await expect(block.getByRole('link')).toHaveText(['Continuar', 'Registrar diezmo']);
  await bothThemes(page, shot, 'inicio-en-curso');
  await block.getByRole('link', { name: 'Continuar' }).click();
  await expect(page.getByRole('region', { name: /conciliación abierta/i })).toBeVisible();
});

test('en un celular angosto los botones del Inicio se ven completos (issue 194)', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Angosto', 'Rosa Angosto', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  const block = page.getByRole('region', { name: 'Para la próxima reunión' });
  const widths = [360, 320, 390];

  const allFit = async (state: string, names: string[]) => {
    for (const width of widths) {
      await page.setViewportSize({ width, height: 740 });
      for (const name of names) await expectContentToFit(block.getByRole('link', { name }));
      await expectNoSidewaysScroll(page);
      await page.screenshot({ path: testInfo.outputPath(`inicio-${state}-${width}.png`), fullPage: true });
    }
  };

  await allFit('sin-conciliacion', ['Registrar diezmo', 'Empezar conteo']);

  await block.getByRole('link', { name: 'Empezar conteo' }).click();
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  await expect(page.getByRole('region', { name: /conciliación abierta/i })).toBeVisible();
  await page.goto('/');
  await allFit('en-curso', ['Continuar', 'Registrar diezmo']);
});
