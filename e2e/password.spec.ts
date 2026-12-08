import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll } from './layout';
import { goTo, signOut } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

/** Cambiar la clave desde Perfil (ALF-96, spec #79): both roles change it and sign in with the new one. */

const NEW_PASSWORD = 'clave-nueva-456';

async function signIn(page: Page, email: string, password: string, church: string) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Clave').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: church, exact: true })).toBeVisible();
}

/** The password form: beside the data on a laptop, a screen of its own on a phone. */
async function openPasswordForm(page: Page, isMobile: boolean) {
  if (isMobile) {
    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Más', exact: true }).click();
    await page.getByRole('main').getByRole('link', { name: 'Perfil', exact: true }).click();
    await page.getByRole('navigation', { name: 'Cambiar datos' }).getByRole('button', { name: /^Cambiar clave/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Cambiar clave' })).toBeVisible();
    return;
  }
  await page.getByRole('group', { name: 'Usuario' }).getByRole('link', { name: 'Perfil', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Perfil' })).toBeVisible();
}

async function changePassword(page: Page, current: string, next: string) {
  await page.getByLabel('Clave actual', { exact: true }).fill(current);
  await page.getByLabel('Clave nueva', { exact: true }).fill(next);
  await page.getByLabel('Repita la clave nueva').fill(next);
  await page.getByRole('button', { name: 'Cambiar clave', exact: true }).click();
}

async function changeAndSignInAgain(
  page: Page,
  person: { email: string; password: string },
  church: string,
  isMobile: boolean,
) {
  await openPasswordForm(page, isMobile);
  const button = page.getByRole('button', { name: 'Cambiar clave', exact: true });
  await expect(button).toBeDisabled();
  await expectNoSidewaysScroll(page);

  await changePassword(page, 'no-es-la-clave', NEW_PASSWORD);
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('La clave actual no es correcta.');

  await changePassword(page, person.password, NEW_PASSWORD);
  await expect(page.getByRole('status')).toHaveText('Datos actualizados');
  // The session of this device stays open.
  await page.reload();
  await expect(page).toHaveURL(/\/perfil$/);

  await signOut(page);
  await signIn(page, person.email, NEW_PASSWORD, church);
}

// One test: the invitation of the pastor is used once.
test('el tesorero y el pastor cambian su clave y entran con la nueva', async ({ page, context, browser, isMobile }, testInfo) => {
  test.slow();
  const tag = `${testInfo.project.name.replace(/\W+/g, '')}${testInfo.retry}${testInfo.repeatEachIndex}${Date.now()}`;
  const church = registerChurch('Clave', 'Ana Prueba', tag);
  const pastor = { email: `clave-pastor-${tag}@ejemplo.test`, password: 'clave-del-pastor-1' };

  await signInAndAccept(page, church);
  // The same treasurer on another computer.
  const other = await browser.newContext();
  const elsewhere = await other.newPage();
  await signIn(elsewhere, church.email, church.password, church.name);

  await changeAndSignInAgain(page, church, church.name, isMobile);
  await elsewhere.reload();
  await expect(elsewhere).toHaveURL(/\/login$/);
  await other.close();

  await goTo(page, 'Equipo');
  await page.getByRole('button', { name: 'Invitar a un pastor' }).filter({ visible: true }).click();
  const invite = page.getByRole('dialog', { name: 'Invitar a un pastor' });
  await invite.getByLabel('Correo del pastor').fill(pastor.email);
  await invite.getByRole('button', { name: 'Crear invitación' }).click();
  const link = await page.getByRole('dialog', { name: 'Invitación lista' }).getByLabel('Enlace de la invitación').inputValue();
  await page.getByRole('dialog').getByRole('button', { name: 'Listo' }).click();
  await signOut(page);

  await context.clearCookies();
  await page.goto(link);
  await page.getByLabel('Su nombre').fill('Pablo Prueba');
  await page.getByLabel('Cree una clave').fill(pastor.password);
  await page.getByRole('button', { name: 'Crear clave y entrar' }).click();
  await expect(page.getByRole('heading', { name: church.name, exact: true })).toBeVisible();
  await changeAndSignInAgain(page, pastor, church.name, isMobile);
});
