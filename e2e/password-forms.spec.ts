import { expect, test, type Page, type Request } from '@playwright/test';
import { createDb } from '../src/server/db';
import { invitePastor } from '../src/server/treasury';
import { TEST_CHURCH } from './fixtures';
import { expectNoSidewaysScroll } from './layout';

// The page before it hydrates, as on a slow phone: only the HTML of the server.
test.use({ javaScriptEnabled: false });

/** Presses Enter on the field and returns the navigation it started, if any. */
async function submitWithEnter(page: Page, label: string): Promise<Request | null> {
  const navigation = page.waitForRequest((request) => request.isNavigationRequest(), { timeout: 2_000 }).catch(() => null);
  await page.getByLabel(label).press('Enter');
  const request = await navigation;
  if (request) await page.waitForLoadState();
  return request;
}

/** A fresh invitation of the test church, made by the service as the treasurer would. */
async function invitationPath(email: string): Promise<string> {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const treasurer = await db.user.findUniqueOrThrow({ where: { email: TEST_CHURCH.treasurer.email }, select: { id: true } });
    const { token } = await invitePastor(db, treasurer.id, { email });
    return `/invitacion/${token}`;
  } finally {
    await db.$disconnect();
  }
}

test('the sign in form never puts the clave in the URL before the page hydrates', async ({ page }) => {
  const { email, password } = TEST_CHURCH.treasurer;
  await page.goto('/login');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Clave').fill(password);

  const request = await submitWithEnter(page, 'Clave');

  expect(page.url()).not.toContain(password);
  expect(request?.url() ?? '').not.toContain(password);
  // Neither by Enter nor by the button, and by POST if anything else submits it.
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeDisabled();
  await expect(page.locator('form')).toHaveAttribute('method', /^post$/i);
  await expectNoSidewaysScroll(page);
});

test('the invitation form sends the clave by POST before the page hydrates', async ({ page }, testInfo) => {
  // The invitation is used once: a pastor of its own for each run.
  const tag = `${testInfo.project.name}${testInfo.retry}${testInfo.repeatEachIndex}${Date.now()}`;
  const password = 'clave-del-pastor-1';
  await page.goto(await invitationPath(`sin-js-${tag}@ejemplo.test`));
  await page.getByLabel('Su nombre').fill('Elena Sin Script');
  await page.getByLabel('Cree una clave').fill(password);
  await expectNoSidewaysScroll(page);

  const request = await submitWithEnter(page, 'Cree una clave');

  expect(page.url()).not.toContain(password);
  expect(request?.url() ?? '').not.toContain(password);
  expect(request?.method()).not.toBe('GET');
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
});
