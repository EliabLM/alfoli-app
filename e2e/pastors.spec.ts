import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { expectNoSidewaysScroll } from './layout';
import { goTo, signOut } from './navigation';

async function signIn(page: Page, email: string, password: string, heading: string | RegExp) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Clave').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: heading })).toBeVisible();
}

const bar = (page: Page) => page.getByRole('navigation', { name: 'Principal' });

/** Anything that writes: the pastor is offered none of it, on any screen. */
const WRITE_BUTTONS = /Registrar|Trasladar|Agregar|Crear|Editar|Anular|Borrar|Desactivar|Invitar|Enviar otra vez|Abrir|Cerrar la conciliación/;

// One test: the invitation is used once, so the steps depend on each other.
test('the treasurer invites a pastor, who creates a clave, signs in and only reads', async ({ page, context }, testInfo) => {
  // A long journey in one test: on a loaded machine the whole of it does not fit
  // in the default 30 s. Each expect keeps its own 5 s.
  test.slow();
  // All runs share one database and the invitation is used up: a pastor of its
  // own for each project (laptop, celular), retry and --repeat-each run.
  const tag = `${testInfo.project.name.replace(/\W+/g, '')}${testInfo.retry}${testInfo.repeatEachIndex}${Date.now()}`;
  // A name carries no numbers: the digits of the tag are written as letters.
  const surname = tag.replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)]);
  const pastor = { name: `Elena ${surname} Ejemplo`, email: `pastor-${tag}@ejemplo.test`, password: 'clave-del-pastor-1' };
  const { treasurer } = TEST_CHURCH;

  // The treasurer invites from Equipo and gets the link to hand over.
  await signIn(page, treasurer.email, treasurer.password, TEST_CHURCH.name);
  await goTo(page, 'Equipo');
  await expect(page.getByRole('heading', { name: 'Equipo', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Invitar a un pastor' }).filter({ visible: true }).click();
  const invite = page.getByRole('dialog', { name: 'Invitar a un pastor' });

  // A wrong email is told apart, with what to do.
  await invite.getByLabel('Correo del pastor').fill('elena@ejemplo');
  await invite.getByRole('button', { name: 'Crear invitación' }).click();
  await expect(invite.getByRole('alert')).toHaveText('Revise el correo: le falta algo, como la @ o el final (.com, .co).');
  await expectNoSidewaysScroll(page);

  await invite.getByLabel('Correo del pastor').fill(pastor.email);
  await invite.getByRole('button', { name: 'Crear invitación' }).click();
  const ready = page.getByRole('dialog', { name: 'Invitación lista' });
  const link = await ready.getByLabel('Enlace de la invitación').inputValue();
  expect(link).toMatch(/\/invitacion\/[\w-]{40,}$/);
  await ready.getByRole('button', { name: 'Listo' }).click();
  await expect(page.getByRole('listitem').or(page.getByRole('row')).filter({ hasText: pastor.email })).toContainText('Pendiente');
  await expectNoSidewaysScroll(page);

  // The same email cannot be invited twice.
  await page.getByRole('button', { name: 'Invitar a un pastor' }).filter({ visible: true }).click();
  await page.getByRole('dialog', { name: 'Invitar a un pastor' }).getByLabel('Correo del pastor').fill(pastor.email);
  await page.getByRole('dialog', { name: 'Invitar a un pastor' }).getByRole('button', { name: 'Crear invitación' }).click();
  await expect(page.getByRole('dialog', { name: 'Invitar a un pastor' }).getByRole('alert')).toContainText('invitación pendiente');
  await page.keyboard.press('Escape');

  // The pastor opens the link, writes their name and a clave, and goes in.
  await context.clearCookies();
  await page.goto(link);
  await expect(page.getByRole('heading', { name: `Entre a las cuentas de ${TEST_CHURCH.name}` })).toBeVisible();
  await expect(page.getByLabel('Correo')).toHaveValue(pastor.email);
  await expectNoSidewaysScroll(page);
  // An invalid name is told apart, with the rule that failed; the field does not cut a long one.
  await page.getByLabel('Cree una clave').fill(pastor.password);
  for (const [name, message] of [
    ['Elena 2', 'El nombre no puede llevar números.'],
    ['a'.repeat(81), 'El nombre puede tener hasta 80 caracteres.'],
  ]) {
    await page.getByLabel('Su nombre').fill(name);
    await page.getByRole('button', { name: 'Crear clave y entrar' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toHaveText(message);
  }
  await page.getByLabel('Su nombre').fill(pastor.name);
  await page.getByLabel('Cree una clave').fill('corta');
  await page.getByRole('button', { name: 'Crear clave y entrar' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('La clave debe tener al menos 8 caracteres.');
  await page.getByLabel('Cree una clave').fill(pastor.password);
  await page.getByRole('button', { name: 'Crear clave y entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
  await expect(page.getByText(`${pastor.name} · Pastor`)).toBeVisible();

  // The navigation of the pastor: no section that writes.
  if (testInfo.project.name === 'celular') {
    await expect(bar(page).getByRole('link')).toHaveText(['Inicio', 'Libro', 'Actas', 'Más']);
    await bar(page).getByRole('link', { name: 'Más', exact: true }).click();
    await expect(page.getByText('Pastor · solo consulta')).toBeVisible();
    await expect(page.getByRole('main').getByRole('link')).toHaveText(['Perfil', 'Miembros', 'Fondos', 'Cuentas', 'Ministerios', 'Rubros', 'Equipo', 'Bitácora']);
    await expectNoSidewaysScroll(page);
  } else {
    await expect(bar(page).getByRole('link')).toHaveText(['Inicio', 'Libro', 'Actas', 'Miembros', 'Fondos', 'Cuentas', 'Ministerios', 'Rubros', 'Equipo', 'Bitácora']);
  }

  // Every screen reads, and none offers a button that writes.
  // The title tells the new screen from the one being left; Actas is titled Conciliación.
  for (const section of ['Libro', 'Actas', 'Miembros', 'Fondos', 'Cuentas', 'Ministerios', 'Rubros', 'Bitácora', 'Equipo']) {
    await goTo(page, section);
    const title = section === 'Actas' ? 'Conciliación' : section;
    await expect(page.getByRole('main').getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
    await expect(page.getByRole('main').getByRole('button', { name: WRITE_BUTTONS })).toHaveCount(0);
    await expectNoSidewaysScroll(page);
  }

  // Equipo says it reads, and lists the pastor without any action.
  await expect(page.getByText('Usted consulta. Los cambios los hace el tesorero.')).toBeVisible();
  await expect(page.getByRole('listitem').or(page.getByRole('row')).filter({ hasText: `${pastor.name} (usted)` })).toBeVisible();

  // Bitácora: the pastor reads who did what, with the invitation they just accepted.
  await goTo(page, 'Bitácora');
  await expect(page.getByRole('heading', { name: 'Bitácora', level: 1 })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('invitó a un pastor');
  await expect(page.getByRole('main')).toContainText('aceptó la invitación');
  await expect(page.getByRole('main').getByText(pastor.name).filter({ visible: true }).first()).toBeVisible();

  // A screen that only writes sends the pastor back to the book.
  await page.goto('/libro/00000000-0000-4000-8000-000000000001/editar');
  await expect(page).toHaveURL(/\/libro$/);

  // The link is used: it no longer works, and the pastor enters with their email and clave.
  await signOut(page);
  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Esta invitación ya no sirve' })).toBeVisible();
  await page.getByRole('link', { name: 'Ir a entrar' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, pastor.email, pastor.password, TEST_CHURCH.name);
});
