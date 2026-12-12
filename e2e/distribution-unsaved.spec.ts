import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

async function openDistribution(page: Page, testInfo: TestInfo, kind: string, treasurer: string) {
  const church = registerChurch(kind, treasurer, `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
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
  await reconnect();
  await goTo(page, 'Conciliar');

  await expect(concept).toHaveValue('Pastor Samuel Ortiz');
  await expect(distribution.getByText(/quedó un cambio del reparto sin guardar/)).toBeVisible();
  await retry.click();
  await expect(saved).toHaveText('Guardado · la conciliación sigue abierta');
  await page.reload();
  await expect(concept).toHaveValue('Pastor Samuel Ortiz');
});
