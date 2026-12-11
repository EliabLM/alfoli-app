import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { entryLine, openRecord, pickAccount, pickFund, save } from './ledger-page';
import { enterAsNewPastor, registerChurch, signInAndAccept } from './own-church';

/**
 * Issue 185, the end of spec 181: the treasurer closes a reconciliation and the
 * home page (Inicio) shows what is next, the balances, the last meeting and the
 * trend; the pastor reads the same, without buttons. Invented figures.
 */

/** Light and dark, for the pull request. */
async function bothThemes(page: Page, path: (name: string) => string, name: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: path(`${name}-${colorScheme}.png`), fullPage: true });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

test('inicio de punta a punta: el tesorero cierra una reunión y los cuatro bloques la reflejan; el pastor lee lo mismo sin botones', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const shot = (file: string) => testInfo.outputPath(file);
  const church = registerChurch('Inicio completo', 'Rosa Completa', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);

  // A new church has no trend yet.
  const trend = page.getByRole('region', { name: 'Tendencia' });
  await expect(page.getByRole('region', { name: 'Para la próxima reunión' })).toBeVisible();
  await expect(trend).toHaveCount(0);

  // An anonymous tithe and an offering, then the count and the closing.
  await page.getByRole('link', { name: 'Registrar diezmo' }).click();
  const tithe = page.getByRole('dialog', { name: /^Registrar (movimiento|ingreso)$/ });
  await tithe.getByRole('checkbox', { name: 'Anónimo' }).check({ force: true });
  await tithe.getByLabel('Monto').fill('85000');
  await tithe.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Ingreso guardado.' })).toBeVisible();
  await page.goto('/libro');
  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('20000');
  await pickFund(income, 'Ofrenda');
  await pickAccount(income, 'Efectivo');
  await save(income, 'Ingreso');
  await expect(entryLine(page, 'Ofrenda').first()).toBeVisible();

  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(open).toHaveCount(0);

  // The four blocks, in their order.
  const blocks = async () => {
    await goTo(page, 'Inicio');
    await expect(page.getByRole('region', { name: 'Para la próxima reunión' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Saldos' })).toBeVisible();
    const last = page.getByRole('link', { name: 'Última reunión' });
    await expect(last).toContainText(/Quincena del \d+ de [a-z]+ · Reunión del /);
    await expect(last.getByRole('definition')).toHaveCount(7);
    // The tithe of tithes (10 % of $85.000, to the thousand) is the distribution.
    await expect(last.getByRole('definition')).toHaveText(['$85.000', '$20.000', '$105.000', '$0', '$105.000', '$8.000', '$97.000']);
    await expect(last).toContainText('Cuadró');
    await expect(trend).toBeVisible();
    await expect(trend.getByRole('list', { name: 'Últimas reuniones' }).getByRole('listitem')).toHaveCount(1);
    await expect(trend.getByRole('listitem', { name: /diezmo \$85\.000, ofrenda \$20\.000, total \$105\.000$/ })).toBeVisible();
    await expect(trend.getByRole('list', { name: 'Leyenda' })).toHaveText(/Diezmo\s*Ofrenda/);
    await expectNoSidewaysScroll(page);
  };
  await blocks();
  const balances = page.getByRole('region', { name: 'Saldos' });
  await expect(balances.getByRole('link', { name: /^Fondo General \$97\.000/ })).toBeVisible();
  await expect(balances.getByRole('list').getByRole('link')).toHaveText(['Diezmo de diezmos$8.000']);
  await expect(page.getByRole('link', { name: 'Registrar diezmo' })).toBeVisible();
  await bothThemes(page, shot, 'inicio-completo');

  // The trend reads well on a narrow phone too.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 740 });
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: shot('inicio-completo-320.png'), fullPage: true });
  await page.setViewportSize(size);

  // The pastor reads the same, with no button to register, count or go on.
  await enterAsNewPastor(page, church);
  await blocks();
  await expect(page.getByRole('link', { name: 'Registrar diezmo' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Empezar conteo' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Continuar' })).toHaveCount(0);
  await bothThemes(page, shot, 'inicio-completo-pastor');
});
