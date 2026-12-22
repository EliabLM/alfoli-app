import { expect as base, test, type Request } from '@playwright/test';
import { goTo } from './navigation';
import { attemptTag } from './own-church';
import { owner, prepare, readyOffline, registered, signIn, twoWithoutNetwork } from './offline-unsent';

const expect = base.configure({ timeout: 20_000 });

test.afterAll(async () => {
  await owner.$disconnect();
});

test('what is Sin enviar goes to the route of the app, one POST for each, and is recorded once', async ({ page, context }, testInfo) => {
  test.slow();
  const church = await prepare('ruta-estable', attemptTag(testInfo));
  await signIn(page, church, true);
  await goTo(page, 'Libro');
  await readyOffline(page, church.kind);
  await context.setOffline(true);
  await page.reload();
  await twoWithoutNetwork(page, church);

  const sent: Request[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/sin-enviar') sent.push(request);
  });
  await context.setOffline(false);

  await expect.poll(async () => (await registered(church.churchId)).length, { timeout: 30_000 }).toBe(2);
  expect(sent).toHaveLength(2);
  expect(sent.every((request) => request.method() === 'POST')).toBe(true);
  expect(await registered(church.churchId)).toHaveLength(2);
  const answers = await Promise.all(sent.map(async (request) => (await request.response())?.status()));
  expect(answers).toEqual([200, 200]);
});
