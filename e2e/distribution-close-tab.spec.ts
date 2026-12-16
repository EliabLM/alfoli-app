import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { goTo } from './navigation';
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
  return { concept, saved };
}

async function holdSaves(page: Page) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let sent = 0;
  await page.route('**/*', async (route) => {
    const request = route.request();
    if (!request.headers()['next-action'] || !request.postData()?.includes('"lines"')) return route.fallback();
    sent += 1;
    await held;
    await route.fallback();
  });
  return { sent: () => sent, release: () => release() };
}

test('closing the tab with a change waiting behind a save on its way warns, and the change gets saved on staying', async ({ page }, testInfo) => {
  const { concept, saved } = await openDistribution(page, testInfo, 'Cierre', 'Rosa Cierre');
  const saves = await holdSaves(page);
  await concept.click();
  await concept.fill('Pastor Samuel');
  await expect.poll(saves.sent).toBe(1);
  await concept.fill('Pastor Samuel Ortiz');

  const asked = page.waitForEvent('dialog', { timeout: 5_000 });
  await page.close({ runBeforeUnload: true });
  const warning = await asked;
  expect(warning.type()).toBe('beforeunload');
  await warning.dismiss();

  saves.release();
  await expect(saved).toHaveText('Guardado · la conciliación sigue abierta');
  await page.reload();
  await expect(concept).toHaveValue('Pastor Samuel Ortiz');

  await concept.click();
  const closed = page.waitForEvent('close', { timeout: 5_000 });
  await page.close({ runBeforeUnload: true });
  await closed;
});

test('moving inside the app with a save on its way does not warn, and the last change gets saved', async ({ page }, testInfo) => {
  const { concept, saved } = await openDistribution(page, testInfo, 'Paseo', 'Rosa Paseo');
  const saves = await holdSaves(page);
  let warnings = 0;
  page.on('dialog', (dialog) => {
    warnings += 1;
    void dialog.accept();
  });
  await concept.click();
  await concept.fill('Pastor Samuel');
  await expect.poll(saves.sent).toBe(1);
  await concept.fill('Pastor Samuel Ortiz');

  await goTo(page, 'Libro');
  await expect(page).toHaveURL(/\/libro$/);
  const second = page.waitForResponse((response) => response.request().postData()?.includes('Pastor Samuel Ortiz') ?? false);
  saves.release();
  await second;
  expect(saves.sent()).toBe(2);
  expect(warnings).toBe(0);

  await goTo(page, 'Conciliar');
  await expect(concept).toHaveValue('Pastor Samuel Ortiz');
  await expect(saved).toHaveText('Guardado · la conciliación sigue abierta');
  await page.reload();
  await expect(concept).toHaveValue('Pastor Samuel Ortiz');
  expect(warnings).toBe(0);
});
