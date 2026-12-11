import { expect, test } from '@playwright/test';
import { expectNoSidewaysScroll } from './layout';
import { goTo } from './navigation';
import { entryLine, openRecord, pickFund, save } from './ledger-page';
import { registerChurch, signInAndAccept } from './own-church';

/**
 * Issue 242: a meeting that only carried reversals has a negative total. On a
 * 360 px phone the Tendencia writes it short, with its sign, and the home page
 * does not get wider. Invented figures.
 */

async function closeMeeting(page: Parameters<typeof goTo>[0], treasurer: string) {
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(open).toHaveCount(0);
}

test('la Tendencia con una reunión de total negativo cabe en 360 px, con el total corto y con su signo', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Tendencia negativa', 'Rosa Negativa', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  const concept = 'Ofrenda repetida del jueves';
  await signInAndAccept(page, church);

  // An offering, its meeting, its reversal and a second meeting that only holds the reversal.
  await page.goto('/libro');
  const form = await openRecord(page, 'Ingreso');
  await form.getByLabel('Monto').pressSequentially('250000');
  await pickFund(form, 'Ofrenda');
  await form.getByLabel('Concepto').fill(concept);
  await save(form, 'Ingreso');
  await closeMeeting(page, church.treasurer);

  await page.goto('/libro');
  await entryLine(page, concept).filter({ hasNotText: 'Anulación:' }).getByRole('link', { name: `Anular ${concept}` }).click();
  await page.getByLabel('Motivo').fill('Se registró dos veces.');
  await page.getByRole('button', { name: 'Anular movimiento' }).click();
  await expect(entryLine(page, `Anulación: ${concept}`)).toContainText('Pendiente');
  await closeMeeting(page, church.treasurer);

  await page.setViewportSize({ width: 360, height: 740 });
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await goTo(page, 'Inicio');
    const trend = page.getByRole('region', { name: 'Tendencia' });
    await expect(trend).toBeVisible();
    const bars = trend.getByRole('list', { name: 'Últimas reuniones' }).getByRole('listitem');
    await expect(bars).toHaveCount(2);
    await expect(bars.last()).toHaveAccessibleName(/total −\$250\.000$/);
    await expect(bars.locator('[data-total]')).toHaveText(['$250 mil', '−$250 mil']);
    await expectNoSidewaysScroll(page);

    // The last meeting's link stays inside the screen, and each total inside its column.
    const link = await page.getByRole('link', { name: 'Última reunión' }).boundingBox();
    expect(link!.x + link!.width).toBeLessThanOrEqual(360);
    for (const bar of await bars.all()) {
      const spill = await bar.evaluate((item) => {
        const total = item.querySelector('[data-total]')!.getBoundingClientRect();
        const column = item.getBoundingClientRect();
        return Math.max(column.left - total.left, total.right - column.right);
      });
      expect(spill, 'pixels of the total outside its column').toBeLessThanOrEqual(0);
    }
    await page.screenshot({ path: testInfo.outputPath(`inicio-negativo-${colorScheme}.png`), fullPage: true });
  }
});
