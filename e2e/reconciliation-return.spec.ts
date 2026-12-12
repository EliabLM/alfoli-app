import { expect, test, type Page } from '@playwright/test';
import { showPart } from './count-page';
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

test('back in the opening balances, the fields show the balances and the real money that were saved', async ({ page }, testInfo) => {
  const church = registerChurch('Retorno', 'Rosa Retorno', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Cargar saldos iniciales' }).click();
  const balances = page.getByRole('region', { name: 'Saldos iniciales' });
  const general = balances.getByRole('group', { name: 'General', exact: true });
  const cash = page.getByRole('region', { name: 'Plata real' }).getByRole('group', { name: 'Efectivo' });
  await expect(general).toBeVisible();
  await preloadFromTheMenu(page);

  await general.getByLabel('Efectivo').pressSequentially('500000');
  await balances.getByRole('button', { name: 'Guardar saldos iniciales' }).click();
  await expect(balances.getByRole('status')).toHaveText('Guardado');
  await showPart(page, 'Plata real');
  await cash.getByLabel('Efectivo que tienen los pastores').pressSequentially('480000');
  await cash.getByRole('button', { name: 'Guardar' }).click();
  await expect(cash.getByTestId('difference')).toHaveText('Falta $20.000');

  await goTo(page, 'Libro');
  await expect(page).toHaveURL(/\/libro$/);
  await goTo(page, 'Conciliar');

  await showPart(page, 'Saldos iniciales');
  await expect(general.getByLabel('Efectivo')).toHaveValue('500.000');
  await showPart(page, 'Plata real');
  await expect(cash.getByLabel('Efectivo que tienen los pastores')).toHaveValue('480.000');
});

test('back in the meeting, the reparto is not editable until the saved one arrives', async ({ page }, testInfo) => {
  const church = registerChurch('Espera', 'Rosa Espera', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const distribution = page.getByRole('region', { name: 'Reparto', exact: true });
  const payroll = distribution.getByRole('group', { name: /^Nómina/ });
  await expect(payroll).toBeVisible();
  await preloadFromTheMenu(page);

  await payroll.getByLabel('Concepto de Nómina').fill('Pastor Samuel Ortiz');
  await expect(distribution.getByRole('status').filter({ hasText: 'Guardado' })).toHaveText('Guardado · la conciliación sigue abierta');
  await goTo(page, 'Libro');
  await expect(page).toHaveURL(/\/libro$/);

  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/conciliacion', async (route) => {
    if (route.request().method() === 'POST') await held;
    await route.continue();
  });
  await goTo(page, 'Conciliar');

  await expect(payroll.getByLabel('Concepto de Nómina')).toHaveValue('');
  await expect(payroll.getByLabel('Concepto de Nómina')).toBeDisabled();
  await expect(distribution.getByRole('button', { name: 'Agregar' })).toBeDisabled();
  release();
  await expect(payroll.getByLabel('Concepto de Nómina')).toHaveValue('Pastor Samuel Ortiz');
  await expect(payroll.getByLabel('Concepto de Nómina')).toBeEnabled();
});
