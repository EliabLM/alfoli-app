import { expect, test, type Page } from '@playwright/test';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

async function preloadFromTheMenu(page: Page) {
  const preloaded = page.waitForResponse(
    (response) => response.url().includes('/conciliacion?') && response.request().headers()['next-router-prefetch'] === '1',
  );
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Conciliar', exact: true }).hover();
  await preloaded;
}

test('back in the meeting, changing a line of the reparto keeps what was saved in the others', async ({ page }, testInfo) => {
  const church = registerChurch('Regreso', 'Rosa Regreso', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const distribution = page.getByRole('region', { name: 'Reparto', exact: true });
  const payroll = distribution.getByRole('group', { name: /^Nómina/ });
  const tithe = distribution.getByRole('group', { name: 'Diezmo de diezmos' });
  await expect(payroll).toBeVisible();
  await preloadFromTheMenu(page);

  await payroll.getByLabel('Concepto de Nómina').fill('Pastor Samuel Ortiz');
  await payroll.getByLabel('Monto de Pastor Samuel Ortiz en Efectivo').pressSequentially('1800000');
  await expect(distribution.getByRole('status').filter({ hasText: 'Guardado' })).toHaveText('Guardado · la conciliación sigue abierta');

  await goTo(page, 'Libro');
  await expect(page).toHaveURL(/\/libro$/);
  await goTo(page, 'Conciliar');

  await expect(distribution).toContainText('Se guarda solo con cada cambio, mientras la conciliación siga abierta.');
  await tithe.getByLabel('Monto de Diezmo de diezmos en Efectivo').fill('20000');
  await expect(distribution.getByRole('status').filter({ hasText: 'Guardado' })).toHaveText('Guardado · la conciliación sigue abierta');
  await page.reload();
  await expect(tithe.getByLabel('Monto de Diezmo de diezmos en Efectivo')).toHaveValue('20.000');
  await expect(payroll.getByLabel('Concepto de Nómina')).toHaveValue('Pastor Samuel Ortiz');
  await expect(payroll.getByLabel('Monto de Pastor Samuel Ortiz en Efectivo')).toHaveValue('1.800.000');
});
