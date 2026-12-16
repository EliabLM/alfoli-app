import { expect, test, type BrowserContext, type Page, type TestInfo } from '@playwright/test';
import { createDb, type Db } from '../src/server/db';
import { openRecord, pickFund } from './ledger-page';
import { attemptTag, registerChurch, signInAndAccept } from './own-church';

const DAY = 24 * 60 * 60 * 1000;
const fromNow = (days: number) => new Date(Date.now() + days * DAY);

async function fresh(page: Page, testInfo: TestInfo, kind: string) {
  const church = registerChurch(kind, 'Rosa Renovada', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await page.waitForLoadState('networkidle');
  return church;
}

async function withSessions<T>(email: string, fn: (db: Db, userId: string) => Promise<T>) {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return await fn(db, id);
  } finally {
    await db.$disconnect();
  }
}

const setSession = (email: string, data: { createdAt: Date; updatedAt: Date; expiresAt: Date }) =>
  withSessions(email, (db, userId) => db.session.updateMany({ where: { userId }, data }));

const daysLeftInDatabase = (email: string) =>
  withSessions(email, async (db, userId) => {
    const { expiresAt } = await db.session.findFirstOrThrow({ where: { userId } });
    return (expiresAt.getTime() - Date.now()) / DAY;
  });

async function sessionCookie(context: BrowserContext) {
  return (await context.cookies()).find((cookie) => cookie.name.endsWith('better-auth.session_token'));
}

const daysLeftInBrowser = async (context: BrowserContext) => ((await sessionCookie(context))!.expires * 1000 - Date.now()) / DAY;

test('un guardado con la sesión por renovar recibe solo su respuesta (issue 341)', async ({ page }, testInfo) => {
  test.slow();
  const church = await fresh(page, testInfo, 'GuardaPorRenovar');
  await page.goto('/libro');
  const form = await openRecord(page, 'Ingreso');
  await pickFund(form, 'Diezmo');
  await form.getByRole('checkbox', { name: 'Anónimo' }).check();
  await form.getByLabel('Monto').fill('11000');
  await page.waitForLoadState('networkidle');
  await setSession(church.email, { createdAt: fromNow(-3), updatedAt: fromNow(-3), expiresAt: fromNow(4) });

  const answered = page.waitForResponse((response) => !!response.request().headers()['next-action']);
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();
  const answer = await answered;

  expect(answer.status()).toBe(200);
  expect((await answer.allHeaders())['set-cookie'] ?? '').not.toContain('session_token');
  expect(answer.headers()['x-action-revalidated'] ?? '[[],0,0]').toBe('[[],0,0]');
  expect((await answer.body()).length).toBeLessThan(2_000);
});

test('quien abre la app con la sesión por renovar queda con 7 días en la base y en el navegador (issue 341)', async ({ page, context }, testInfo) => {
  test.slow();
  const church = await fresh(page, testInfo, 'AbreYRenueva');
  await page.goto('about:blank');
  await setSession(church.email, { createdAt: fromNow(-6.5), updatedAt: fromNow(-6.5), expiresAt: fromNow(0.5) });
  await context.addCookies([{ ...(await sessionCookie(context))!, expires: Math.floor(fromNow(0.5).getTime() / 1000) }]);

  await page.goto('/');
  await expect(page.getByRole('heading', { name: church.name })).toBeVisible();

  await expect.poll(() => daysLeftInBrowser(context)).toBeGreaterThan(6.9);
  expect(await daysLeftInDatabase(church.email)).toBeGreaterThan(6.9);
});

test('si la respuesta de la renovación se perdió, la siguiente apertura pone al día la cookie (issue 341)', async ({ page, context }, testInfo) => {
  test.slow();
  const church = await fresh(page, testInfo, 'RespuestaPerdida');
  await page.goto('about:blank');
  await setSession(church.email, { createdAt: fromNow(-6.5), updatedAt: fromNow(0), expiresAt: fromNow(7) });
  await context.addCookies([{ ...(await sessionCookie(context))!, expires: Math.floor(fromNow(0.5).getTime() / 1000) }]);

  await page.goto('/');
  await expect(page.getByRole('heading', { name: church.name })).toBeVisible();

  await expect.poll(() => daysLeftInBrowser(context)).toBeGreaterThan(6.9);
});

test('quien no usa la app en 7 días tiene que volver a entrar (issue 341)', async ({ page }, testInfo) => {
  test.slow();
  const church = await fresh(page, testInfo, 'SinUso');
  await page.goto('about:blank');
  await setSession(church.email, { createdAt: fromNow(-8), updatedAt: fromNow(-8), expiresAt: fromNow(-1) });

  await page.goto('/');

  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/libro');
  await expect(page).toHaveURL(/\/login$/);
});

test('la sesión también se renueva en el aviso de privacidad, antes de aceptarlo (issue 341)', async ({ page, context }, testInfo) => {
  test.slow();
  const church = registerChurch('AvisoYRenueva', 'Rosa Renovada', attemptTag(testInfo));
  await page.goto('/login');
  await page.getByLabel('Correo').fill(church.email);
  await page.getByLabel('Clave').fill(church.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/privacidad$/);
  await page.waitForLoadState('networkidle');
  await page.goto('about:blank');
  await setSession(church.email, { createdAt: fromNow(-6.5), updatedAt: fromNow(-6.5), expiresAt: fromNow(0.5) });
  await context.addCookies([{ ...(await sessionCookie(context))!, expires: Math.floor(fromNow(0.5).getTime() / 1000) }]);

  await page.goto('/privacidad');
  await expect(page.getByRole('button', { name: 'Aceptar y continuar' })).toBeVisible();

  await expect.poll(() => daysLeftInBrowser(context)).toBeGreaterThan(6.9);
  expect(await daysLeftInDatabase(church.email)).toBeGreaterThan(6.9);
});
