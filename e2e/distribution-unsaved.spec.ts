import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { goTo, signOut } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';
import { openWithProposal } from './open-reconciliation';

async function openDistribution(page: Page, testInfo: TestInfo, kind: string, treasurer: string) {
  const church = registerChurch(kind, treasurer, `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await goTo(page, 'Conciliar');
  await openWithProposal(page);
  const distribution = page.getByRole('region', { name: 'Reparto', exact: true });
  const concept = distribution.getByRole('group', { name: /^Nómina/ }).getByLabel('Concepto de Nómina');
  await expect(concept).toBeEnabled();
  const saved = distribution.getByRole('status').filter({ hasText: 'Guardado' });
  const retry = distribution.getByRole('button', { name: 'Intentar de nuevo' });
  return { church, distribution, concept, saved, retry };
}

async function cutSaves(page: Page) {
  await page.route('**/*', (route) => {
    const request = route.request();
    if (!request.headers()['next-action'] || !request.postData()?.includes('"lines"')) return route.fallback();
    return route.abort('internetdisconnected');
  });
  return () => page.unrouteAll();
}

test('a change that could not be saved is still there after moving to another screen, and can be retried', async ({ page }, testInfo) => {
  const { distribution, concept, saved, retry } = await openDistribution(page, testInfo, 'Corte', 'Rosa Corte');
  const reconnect = await cutSaves(page);
  await concept.fill('Pastor Samuel Ortiz');
  await expect(retry).toBeVisible();

  await goTo(page, 'Libro');
  await expect(page).toHaveURL(/\/libro$/);
  const asked = page.waitForEvent('dialog', { timeout: 5_000 });
  await page.close({ runBeforeUnload: true });
  await (await asked).dismiss();
  await reconnect();
  await goTo(page, 'Conciliar');

  await expect(concept).toHaveValue('Pastor Samuel Ortiz');
  await expect(distribution.getByText(/quedó un cambio del reparto sin guardar/)).toBeVisible();
  await retry.click();
  await expect(saved).toHaveText('Guardado · la conciliación sigue abierta');
  await page.reload();
  await expect(concept).toHaveValue('Pastor Samuel Ortiz');
});

test('a change that could not be saved does not overwrite the reparto saved from another tab', async ({ page, context }, testInfo) => {
  const { distribution, concept, saved, retry } = await openDistribution(page, testInfo, 'Cruce', 'Rosa Cruce');
  const reconnect = await cutSaves(page);
  await concept.fill('Pastor Samuel');
  await expect(retry).toBeVisible();
  await goTo(page, 'Libro');
  await expect(page).toHaveURL(/\/libro$/);

  const other = await context.newPage();
  await other.goto('/conciliacion');
  const otherRegion = other.getByRole('region', { name: 'Reparto', exact: true });
  const otherConcept = otherRegion.getByRole('group', { name: /^Nómina/ }).getByLabel('Concepto de Nómina');
  await expect(otherConcept).toBeEnabled();
  await otherConcept.fill('Tesorera Marta Díaz');
  await expect(otherRegion.getByRole('status').filter({ hasText: 'Guardado' })).toBeVisible();
  await other.close();

  await reconnect();
  await goTo(page, 'Conciliar');

  await expect(distribution.getByText(/ya hay un reparto más nuevo/)).toBeVisible();
  await expect(concept).toHaveValue('Tesorera Marta Díaz');
  await expect(retry).toBeHidden();
  await distribution.getByRole('button', { name: 'Entendido' }).click();
  await expect(distribution.getByText(/ya hay un reparto más nuevo/)).toBeHidden();
  await expect(saved).toHaveText('Guardado · la conciliación sigue abierta');
});

test('signing out forgets the change that could not be saved', async ({ page }, testInfo) => {
  const { church, distribution, concept, retry } = await openDistribution(page, testInfo, 'Salida', 'Rosa Salida');
  const reconnect = await cutSaves(page);
  await concept.fill('Pastor Samuel');
  await expect(retry).toBeVisible();
  await goTo(page, 'Libro');
  await expect(page).toHaveURL(/\/libro$/);
  await reconnect();

  await signOut(page);
  await page.getByLabel('Correo').fill(church.email);
  await page.getByLabel('Clave').fill(church.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: church.name })).toBeVisible();
  await goTo(page, 'Conciliar');

  await expect(concept).toBeEnabled();
  await expect(concept).toHaveValue('');
  await expect(distribution.getByText(/quedó un cambio del reparto sin guardar/)).toBeHidden();
  await expect(retry).toBeHidden();
});

test('once the reconciliation is closed elsewhere, the change that could not be saved is dropped and said so', async ({ page, context }, testInfo) => {
  const { church, concept, retry } = await openDistribution(page, testInfo, 'Cerrada', 'Rosa Cerrada');
  const reconnect = await cutSaves(page);
  await concept.fill('Pastor Samuel');
  await expect(retry).toBeVisible();
  await goTo(page, 'Libro');
  await expect(page).toHaveURL(/\/libro$/);

  const other = await context.newPage();
  await other.goto('/conciliacion');
  await expect(other.getByRole('region', { name: 'Reparto', exact: true }).getByLabel('Concepto de Nómina')).toBeEnabled();
  await other.getByRole('checkbox', { name: new RegExp(church.treasurer) }).check();
  await other.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await other.getByRole('alertdialog').getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(other.getByRole('heading', { name: 'Sin conciliación en curso' })).toBeVisible();
  await other.close();

  await reconnect();
  await goTo(page, 'Conciliar');

  await expect(page.getByText(/esa conciliación ya se cerró/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sin conciliación en curso' })).toBeVisible();
});
