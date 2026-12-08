import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll } from './layout';
import { goTo, signOut } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

/** Cambiar el nombre desde Perfil (ALF-95, spec #79): both roles change it and see it at once. */

/** The name form: beside the data on a laptop, a screen of its own on a phone. */
async function openNameForm(page: Page, isMobile: boolean) {
  if (isMobile) {
    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Más', exact: true }).click();
    await page.getByRole('main').getByRole('link', { name: 'Perfil', exact: true }).click();
    await page.getByRole('navigation', { name: 'Cambiar datos' }).getByRole('button', { name: /^Cambiar nombre/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Cambiar nombre' })).toBeVisible();
    return;
  }
  await page.getByRole('group', { name: 'Usuario' }).getByRole('link', { name: 'Perfil', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Perfil' })).toBeVisible();
}

/** The foot of the side menu on a laptop, Más on a phone: the name and the circle of initials. */
async function expectNameInTheApp(page: Page, name: string, initials: string, isMobile: boolean) {
  if (isMobile) {
    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Más', exact: true }).click();
  }
  const place = isMobile ? page.getByRole('region', { name: 'Su cuenta' }) : page.getByRole('group', { name: 'Usuario' });
  await expect(place.getByText(name, { exact: true })).toBeVisible();
  await expect(place.getByText(initials, { exact: true })).toBeVisible();
}

async function changeName(page: Page, name: string, initials: string, isMobile: boolean) {
  await openNameForm(page, isMobile);
  const field = page.getByLabel('Su nombre');
  const button = page.getByRole('button', { name: 'Guardar nombre' });
  await expect(button).toBeDisabled();
  await expectNoSidewaysScroll(page);

  await field.fill(`${name} 2`);
  await button.click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('El nombre no puede llevar números.');

  await field.fill(`  ${name}  `);
  await button.click();
  await expect(page.getByRole('status')).toHaveText('Datos actualizados');
  await expect(page.getByRole('region', { name: 'Sus datos' }).getByRole('definition').filter({ hasText: name })).toBeVisible();
  await expectNameInTheApp(page, name, initials, isMobile);
}

// One test: the invitation of the pastor is used once.
test('el tesorero y el pastor cambian su nombre', async ({ page, context, isMobile }, testInfo) => {
  test.slow();
  const tag = `${testInfo.project.name.replace(/\W+/g, '')}${testInfo.retry}${testInfo.repeatEachIndex}${Date.now()}`;
  const church = registerChurch('Nombre', 'Ana Prueba', tag);
  const pastor = { email: `nombre-pastor-${tag}@ejemplo.test`, password: 'clave-del-pastor-1' };

  await signInAndAccept(page, church);
  await changeName(page, 'Lucía Vargas', 'LV', isMobile);

  await goTo(page, 'Bitácora');
  const entry = isMobile
    ? page.getByRole('link').filter({ hasText: 'cambió su nombre' })
    : page.getByRole('row').filter({ hasText: 'Cambió su nombre' });
  await expect(entry).toContainText('Antes: Ana Prueba · Después: Lucía Vargas');
  await expectNoSidewaysScroll(page);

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
  await changeName(page, 'Elena Rojas', 'ER', isMobile);
});
