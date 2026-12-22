import { expect as base, test } from '@playwright/test';
import { goTo } from './navigation';
import { attemptTag } from './own-church';
import {
  bar,
  cutServerActions,
  keptInBrowser,
  openSignOut,
  owner,
  prepare,
  readyOffline,
  registered,
  signIn,
  twoWithoutNetwork,
  unsentKept,
} from './offline-unsent';

const expect = base.configure({ timeout: 20_000 });

test.afterAll(async () => {
  await owner.$disconnect();
});

test('signing out with unsent asks first: seguir keeps everything, and confirming deletes the copy and the unsent', async ({ page, context }, testInfo) => {
  test.slow();
  const church = await prepare('cerrar-aviso', attemptTag(testInfo));
  await signIn(page, church, true);
  await goTo(page, 'Libro');
  await readyOffline(page, church.kind);
  await context.setOffline(true);
  await page.reload();
  await expect(bar(page)).toHaveText('Sin conexión');
  await twoWithoutNetwork(page, church);

  await cutServerActions(page);
  await context.setOffline(false);
  await expect(page.getByRole('heading', { name: 'Libro', level: 1 })).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  expect(await unsentKept(page)).toBe(2);

  await openSignOut(page);
  const notice = page.getByRole('dialog', { name: '¿Cerrar sesión?' });
  await expect(notice).toContainText(/Tiene 2 registros sin enviar\. Si cierra sesión ahora, se borran de este (celular|dispositivo) y no llegan al libro\./);
  await expect(notice).toContainText('Espere a tener conexión: se envían solos.');
  expect(await unsentKept(page)).toBe(2);

  await notice.getByRole('button', { name: 'Seguir en Alfolí' }).click();
  await expect(notice).toHaveCount(0);
  await expect(page).not.toHaveURL(/\/login$/);
  expect(await unsentKept(page)).toBe(2);
  expect(await keptInBrowser(page)).toContain(`Refrigerio inventado ${church.kind}`);
  expect(await registered(church.churchId)).toEqual([]);

  await openSignOut(page);
  await page.getByRole('dialog', { name: '¿Cerrar sesión?' }).getByRole('button', { name: 'Cerrar sesión y borrarlos' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect.poll(() => keptInBrowser(page)).toBe('');
  expect(await registered(church.churchId)).toEqual([]);
});

test('when the session expires with unsent, it stays and is sent when the same person comes back', async ({ page, context }, testInfo) => {
  test.slow();
  const church = await prepare('sesion-vencida', attemptTag(testInfo));
  await signIn(page, church, true);
  await goTo(page, 'Libro');
  await readyOffline(page, church.kind);
  await context.setOffline(true);
  await page.reload();
  await expect(bar(page)).toHaveText('Sin conexión');
  await twoWithoutNetwork(page, church);

  await context.clearCookies();
  await context.setOffline(false);
  await page.goto('/libro').catch(() => undefined);
  await expect(page).toHaveURL(/\/login$/);
  expect(await unsentKept(page)).toBe(2);
  expect(await registered(church.churchId)).toEqual([]);

  await signIn(page, church);
  await goTo(page, 'Libro');
  await expect.poll(async () => (await registered(church.churchId)).map(({ amount }) => amount), { timeout: 30_000 }).toEqual(['50000.00', '300000.00']);
  await expect.poll(() => unsentKept(page)).toBe(0);
  await expect(page.getByRole('main').getByText('Sin enviar', { exact: true }).filter({ visible: true })).toHaveCount(0);
});

test('another person on that browser never sends what is not theirs, and what stays is sent when its owner comes back', async ({ page, context }, testInfo) => {
  test.slow();
  const tag = attemptTag(testInfo);
  const first = await prepare('ajeno-uno', tag);
  const second = await prepare('ajeno-dos', tag);
  await signIn(page, first, true);
  await goTo(page, 'Libro');
  await readyOffline(page, first.kind);
  await context.setOffline(true);
  await page.reload();
  await expect(bar(page)).toHaveText('Sin conexión');
  await twoWithoutNetwork(page, first);

  await context.clearCookies();
  await context.setOffline(false);
  await page.goto('/login').catch(() => undefined);
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, second, true);
  await goTo(page, 'Libro');
  await expect(page.getByRole('heading', { name: 'Libro', level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('main').getByText('Sin enviar', { exact: true }).filter({ visible: true })).toHaveCount(0);
  await expect(bar(page)).toHaveCount(0);
  expect(await registered(first.churchId)).toEqual([]);
  expect(await registered(second.churchId)).toEqual([]);
  expect(await unsentKept(page)).toBe(2);

  await openSignOut(page);
  await expect(page).toHaveURL(/\/login$/);
  expect(await unsentKept(page)).toBe(2);
  expect(await registered(first.churchId)).toEqual([]);

  await signIn(page, first);
  await goTo(page, 'Libro');
  await expect.poll(async () => (await registered(first.churchId)).map(({ amount }) => amount), { timeout: 30_000 }).toEqual(['50000.00', '300000.00']);
  expect(await registered(second.churchId)).toEqual([]);
  await expect.poll(() => unsentKept(page)).toBe(0);
});
