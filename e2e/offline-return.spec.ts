import { expect, test } from '@playwright/test';
import { findChurchOfUser } from '../src/server/churches';
import { createDb } from '../src/server/db';
import { flags } from '../src/server/flags';
import { goTo } from './navigation';
import { attemptTag, registerChurch, signInAndAccept } from './own-church';

const owner = createDb(process.env.DATABASE_URL!);

test.afterAll(async () => {
  await owner.$disconnect();
});

test('with the network back and /api/health failing once, the page without network returns to the app by itself', async ({ page, context }, testInfo) => {
  test.slow();
  const church = registerChurch('sinred-vuelta', 'Ana Vuelta', attemptTag(testInfo));
  const { id: userId } = await owner.user.findUniqueOrThrow({ where: { email: church.email }, select: { id: true } });
  const churchId = (await findChurchOfUser(owner, userId))!.id;
  await flags.set(owner, { key: 'offline-mode', enabled: true, churchId, operator: 'e2e' });

  await signInAndAccept(page, church);
  await goTo(page, 'Libro');
  await expect(page.getByRole('heading', { name: 'Libro', level: 1 })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect
    .poll(() => page.evaluate(async () => (await indexedDB.databases()).some(({ name }) => name === 'alfoli-copia')))
    .toBe(true);

  const bar = page.getByRole('status').filter({ hasText: 'Sin conexión' });
  await context.setOffline(true);
  await page.reload();
  await expect(bar).toBeVisible();
  await page.evaluate(() => Object.assign(window, { stayedInCopy: true }));

  let asked = 0;
  await page.route('**/api/health', (route) => {
    asked += 1;
    return asked === 1 ? route.abort('connectionrefused') : route.fallback();
  });
  await context.setOffline(false);

  await expect
    .poll(() => page.evaluate(() => 'stayedInCopy' in window).catch(() => false), { timeout: 30_000 })
    .toBe(false);
  await expect(bar).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Libro', level: 1 })).toBeVisible();
  expect(asked).toBeGreaterThanOrEqual(2);
});
