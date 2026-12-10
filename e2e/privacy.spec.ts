import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { goTo, signOut } from './navigation';

/**
 * The acceptance is saved for good (append-only), so each project (laptop,
 * celular) registers its own church and treasurer with the onboarding script.
 */
function registerChurch(project: string) {
  const { password } = TEST_CHURCH.treasurer;
  const church = { name: `${TEST_CHURCH.name} ${project}`, email: `ana-${project}@ejemplo.test`, password };
  execFileSync(
    'pnpm',
    ['-s', 'church:create', '--iglesia', church.name, '--nombre', TEST_CHURCH.treasurer.name, '--correo', church.email],
    { env: { ...process.env, TREASURER_PASSWORD: password }, stdio: 'inherit' },
  );
  return church;
}

type TestChurch = ReturnType<typeof registerChurch>;

async function signIn(page: Page, church: TestChurch) {
  await page.goto('/');
  await page.getByLabel('Correo').fill(church.email);
  await page.getByLabel('Clave').fill(church.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

// One test: the acceptance is saved for good, so the steps depend on each other.
test('the treasurer accepts the privacy notice before using the app and downloads the template', async ({ page }, testInfo) => {
  const church = registerChurch(testInfo.project.name);
  await signIn(page, church);

  // Blocked until accepting, from any page.
  await expect(page).toHaveURL(/\/privacidad$/);
  await expect(page.getByRole('heading', { name: 'Aviso de privacidad' })).toBeVisible();
  await expect(page.getByText('Texto provisional')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/privacidad$/);
  await page.goto('/fondos');
  await expect(page).toHaveURL(/\/privacidad$/);

  // The button stays off until the box is checked.
  const accept = page.getByRole('button', { name: 'Aceptar y continuar' });
  await expect(accept).toBeDisabled();
  await page.getByLabel(/la iglesia es la responsable/i).check();
  await accept.click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: church.name })).toBeVisible();

  // The template downloads from Miembros, where members are added (issue 182).
  await expect(page.getByRole('link', { name: 'Descargar plantilla de autorización' })).toHaveCount(0);
  await goTo(page, 'Miembros');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Descargar plantilla de autorización' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('autorizacion-tratamiento-datos.txt');
  const content = await readFile((await download.path())!, 'utf8');
  expect(content).toContain(church.name);

  // The acceptance is in the log, once, with the version of the text.
  await goTo(page, 'Bitácora');
  const noted = page
    .getByRole('main')
    .getByRole('listitem')
    .or(page.getByRole('row'))
    .filter({ hasText: /aceptó el aviso de privacidad/i });
  await expect(noted).toHaveCount(1);
  await expect(noted).toContainText(TEST_CHURCH.treasurer.name);
  await expect(noted).toContainText('Versión 2026-12-provisional');
  await expectNoSidewaysScroll(page);

  // Accepted for good: signing in again goes straight to the app.
  await signOut(page);
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, church);
  await expect(page.getByRole('heading', { name: church.name })).toBeVisible();
  await expectNoSidewaysScroll(page);
});
