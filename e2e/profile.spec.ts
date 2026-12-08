import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { expectNoSidewaysScroll } from './layout';
import { goTo, signOut } from './navigation';

/** Perfil (ALF-93, spec #79): both roles open it and read their own data. */

type Person = { name: string; email: string; password: string };

async function signIn(page: Page, person: Person) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(person.email);
  await page.getByLabel('Clave').fill(person.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name, exact: true })).toBeVisible();
}

/** The profile screen, with the data of whoever is signed in. */
async function expectProfileOf(page: Page, person: Person, role: string) {
  await expect(page).toHaveURL(/\/perfil$/);
  await expect(page).toHaveTitle('Perfil | Alfolí App');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'Perfil' })).toBeVisible();
  const data = main.getByRole('region', { name: 'Sus datos' });
  for (const text of [person.email, 'Con este correo entra a Alfolí. No se puede cambiar.', role, TEST_CHURCH.name]) {
    await expect(data.getByText(text, { exact: true })).toBeVisible();
  }
  await expect(data.getByRole('definition').filter({ hasText: person.name })).toBeVisible();
  await expectNoSidewaysScroll(page);
}

/** From the foot of the side menu on a laptop (visible and hidden), from Más on a phone. */
async function openProfileEveryWay(page: Page, person: Person, role: string, isMobile: boolean) {
  if (isMobile) {
    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Más', exact: true }).click();
    await page.getByRole('main').getByRole('link', { name: 'Perfil', exact: true }).click();
    await expectProfileOf(page, person, role);
    await expect(page.getByRole('navigation', { name: 'Principal' }).locator('[aria-current="page"]')).toHaveText('Más');
    await page.getByRole('main').getByRole('link', { name: 'Más', exact: true }).click();
    await expect(page).toHaveURL(/\/mas$/);
    return;
  }

  const menu = page.getByRole('complementary', { name: 'Menú' });
  const foot = menu.getByRole('group', { name: 'Usuario' });
  await foot.getByRole('link', { name: 'Perfil', exact: true }).click();
  await expectProfileOf(page, person, role);
  await expect(foot.getByRole('link', { name: 'Perfil', exact: true })).toHaveAttribute('aria-current', 'page');

  await goTo(page, 'Libro');
  await menu.getByRole('button', { name: 'Ocultar menú' }).click();
  const initials = foot.getByRole('link', { name: 'Perfil', exact: true });
  await initials.hover();
  await expect(page.getByRole('tooltip')).toHaveText(`Perfil · ${person.name}`);
  await initials.click();
  await expectProfileOf(page, person, role);
  await menu.getByRole('button', { name: 'Mostrar menú' }).click();
}

// One test: the invitation of the pastor is used once.
test('el tesorero y el pastor abren su perfil', async ({ page, context, isMobile }, testInfo) => {
  test.slow();
  const tag = `${testInfo.project.name.replace(/\W+/g, '')}${testInfo.retry}${testInfo.repeatEachIndex}${Date.now()}`;
  // A name carries no numbers: the digits of the tag are written as letters.
  const surname = tag.replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)]);
  const pastor: Person = { name: `Pablo ${surname}`, email: `perfil-${tag}@ejemplo.test`, password: 'clave-del-pastor-1' };

  await signIn(page, TEST_CHURCH.treasurer);
  await openProfileEveryWay(page, TEST_CHURCH.treasurer, 'Tesorero', isMobile);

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
  await page.getByLabel('Su nombre').fill(pastor.name);
  await page.getByLabel('Cree una clave').fill(pastor.password);
  await page.getByRole('button', { name: 'Crear clave y entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name, exact: true })).toBeVisible();
  await openProfileEveryWay(page, pastor, 'Pastor · solo consulta', isMobile);
});
