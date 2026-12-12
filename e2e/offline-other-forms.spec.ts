import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { createDb } from '../src/server/db';
import { createFund, invitePastor } from '../src/server/treasury';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

const NOT_SAVED = 'No se guardó. Revise la conexión e intente de nuevo.';
const UNSURE =
  'No sabemos si se guardó. Cuando vuelva la conexión, guárdelo otra vez sin cerrar este formulario: no quedará repetido. Si lo cerró o recargó la página, revise primero si ya aparece.';
const notCreated = (what: string) => `No se creó ${what}. Revise la conexión e intente de nuevo.`;

function churchFor(testInfo: TestInfo, kind: string) {
  return registerChurch(kind, `Rosa ${kind}`, `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
}

async function fresh(page: Page, testInfo: TestInfo, kind: string) {
  const church = churchFor(testInfo, kind);
  await signInAndAccept(page, church);
  return church;
}

async function asTreasurerOf<T>(email: string, fn: (db: ReturnType<typeof createDb>, userId: string) => Promise<T>): Promise<T> {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return await fn(db, id);
  } finally {
    await db.$disconnect();
  }
}

const alertIn = (scope: ReturnType<Page['getByRole']>, text: string) => scope.getByRole('alert').filter({ hasText: text });

test('sin conexión, crear y desactivar un fondo avisan sin cambiar la lista', async ({ page, context }, testInfo) => {
  const church = await fresh(page, testInfo, 'SinFondos');
  await asTreasurerOf(church.email, (db, userId) => createFund(db, userId, { name: 'Misiones inventadas' }));
  await goTo(page, 'Fondos');
  await page.getByRole('button', { name: 'Crear fondo' }).click();
  const dialog = page.getByRole('dialog', { name: 'Crear fondo' });
  await dialog.getByLabel('Nombre').fill('Fondo inventado');

  await context.setOffline(true);
  await dialog.getByRole('button', { name: 'Crear fondo' }).click();
  await expect(alertIn(dialog, 'No se creó')).toHaveText(notCreated('el fondo'));
  await expect(dialog.getByLabel('Nombre')).toHaveValue('Fondo inventado');
  await page.keyboard.press('Escape');

  const fund = page.getByRole('listitem', { name: 'Misiones inventadas' });
  await fund.getByRole('button', { name: 'Desactivar' }).click();
  await fund.getByRole('button', { name: 'Desactivar' }).click();
  await expect(alertIn(fund, 'No se guardó')).toHaveText(NOT_SAVED);

  await context.setOffline(false);
  await fund.getByRole('button', { name: 'Desactivar' }).click();
  await expect(page.getByRole('button', { name: 'Desactivados (1)' })).toBeVisible();
});

test('sin conexión, una salida avisa que no se sabe y conserva lo escrito', async ({ page, context }, testInfo) => {
  const church = await fresh(page, testInfo, 'SinSalida');
  const fund = await asTreasurerOf(church.email, (db, userId) =>
    createFund(db, userId, { name: 'Protemplo inventado', openingBalance: '900.000' }),
  );
  await page.goto(`/fondos/${fund.id}`);
  const form = page.getByRole('form', { name: 'Registrar salida' });
  await form.getByLabel('Concepto').fill('Salida inventada');
  await form.getByLabel('Monto').pressSequentially('5000');

  await context.setOffline(true);
  await form.getByRole('button', { name: 'Registrar salida' }).click();
  await expect(form.getByRole('alert')).toHaveText(UNSURE);
  await expect(form.getByLabel('Concepto')).toHaveValue('Salida inventada');
  await expect(form.getByLabel('Monto')).toHaveValue('5.000');

  await context.setOffline(false);
  await form.getByRole('button', { name: 'Registrar salida' }).click();
  await expect(page.getByRole('listitem', { name: 'Salida inventada' })).toHaveCount(1);
});

test('sin conexión, crear una cuenta avisa y conserva lo escrito', async ({ page, context }, testInfo) => {
  await fresh(page, testInfo, 'SinCuenta');
  await goTo(page, 'Cuentas');
  const form = page.getByRole('form', { name: 'Cuenta nueva' });
  await form.getByLabel('Nombre de la cuenta nueva').fill('Banco inventado');

  await context.setOffline(true);
  await form.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(form.getByRole('alert')).toHaveText(notCreated('la cuenta'));
  await expect(form.getByLabel('Nombre de la cuenta nueva')).toHaveValue('Banco inventado');

  await context.setOffline(false);
  await form.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('listitem', { name: 'Banco inventado' })).toBeVisible();
});

test('sin conexión, agregar un miembro avisa y conserva lo escrito', async ({ page, context }, testInfo) => {
  await fresh(page, testInfo, 'SinMiembro');
  await goTo(page, 'Miembros');
  await page.getByRole('button', { name: 'Agregar el primer miembro' }).click();
  const dialog = page.getByRole('dialog', { name: 'Agregar miembro' });
  const name = dialog.getByLabel('Nombre como va en el libro');
  await name.fill('Persona Inventada');

  await context.setOffline(true);
  await dialog.getByRole('button', { name: 'Agregar miembro' }).click();
  await expect(dialog.getByRole('alert')).toHaveText(notCreated('el miembro'));
  await expect(name).toHaveValue('Persona Inventada');

  await context.setOffline(false);
  await dialog.getByRole('button', { name: 'Agregar miembro' }).click();
  await expect(page.getByRole('status')).toHaveText(/Miembro agregado/);
});

test('sin conexión, crear un ministerio avisa y conserva lo escrito', async ({ page, context }, testInfo) => {
  await fresh(page, testInfo, 'SinMinisterio');
  await goTo(page, 'Ministerios');
  const name = page.getByLabel('Nombre del ministerio nuevo');
  await name.fill('Grupo inventado');

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Crear ministerio' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(notCreated('el ministerio'));
  await expect(name).toHaveValue('Grupo inventado');

  await context.setOffline(false);
  await page.getByRole('button', { name: 'Crear ministerio' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Grupo inventado' })).toBeVisible();
});

test('sin conexión, crear un rubro avisa y conserva lo escrito', async ({ page, context }, testInfo) => {
  await fresh(page, testInfo, 'SinRubro');
  await goTo(page, 'Rubros');
  await page.getByRole('button', { name: 'Crear rubro' }).click();
  const form = page.getByRole('form', { name: 'Rubro nuevo' });
  await form.getByLabel('Nombre').fill('Aseo inventado');

  await context.setOffline(true);
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form.getByRole('alert')).toHaveText(notCreated('el rubro'));
  await expect(form.getByLabel('Nombre')).toHaveValue('Aseo inventado');

  await context.setOffline(false);
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('listitem', { name: 'Aseo inventado' })).toBeVisible();
});

test('sin conexión, invitar a un pastor avisa y conserva el correo', async ({ page, context }, testInfo) => {
  const church = await fresh(page, testInfo, 'SinInvitar');
  await goTo(page, 'Equipo');
  await page.getByRole('button', { name: 'Invitar a un pastor' }).filter({ visible: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Invitar a un pastor' });
  const email = dialog.getByLabel('Correo del pastor');
  await email.fill(`pastor-de-${church.email}`);

  await context.setOffline(true);
  await dialog.getByRole('button', { name: 'Crear invitación' }).click();
  await expect(dialog.getByRole('alert')).toHaveText(notCreated('la invitación'));
  await expect(email).toHaveValue(`pastor-de-${church.email}`);

  await context.setOffline(false);
  await dialog.getByRole('button', { name: 'Crear invitación' }).click();
  await expect(page.getByRole('dialog', { name: 'Invitación lista' })).toBeVisible();
});

test('sin conexión, aceptar la invitación avisa y conserva lo escrito', async ({ page, context }, testInfo) => {
  const church = churchFor(testInfo, 'SinAceptar');
  const { token } = await asTreasurerOf(church.email, (db, userId) =>
    invitePastor(db, userId, { email: `pastor-de-${church.email}` }),
  );
  await page.goto(`/invitacion/${token}`);
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Su nombre').fill('Samuel Inventado');
  await page.getByLabel('Cree una clave').fill('clave-del-pastor-1');

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Crear clave y entrar' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'No pudimos crear su clave. Revise la conexión e intente de nuevo.',
  );
  await expect(page.getByLabel('Su nombre')).toHaveValue('Samuel Inventado');
  await expect(page.getByLabel('Cree una clave')).toHaveValue('clave-del-pastor-1');

  await context.setOffline(false);
  await page.getByRole('button', { name: 'Crear clave y entrar' }).click();
  await expect(page.getByText('Samuel Inventado · Pastor')).toBeVisible();
});

test('sin conexión, entrar y aceptar el aviso de privacidad avisan', async ({ page, context }, testInfo) => {
  const church = churchFor(testInfo, 'SinEntrar');
  await page.goto('/login');
  await page.getByLabel('Correo').fill(church.email);
  await page.getByLabel('Clave').fill(church.password);
  const enter = page.getByRole('button', { name: 'Entrar' });
  await expect(enter).toBeEnabled();

  await context.setOffline(true);
  await enter.click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('No pudimos entrar. Revise la conexión e intente de nuevo.');

  await context.setOffline(false);
  await enter.click();
  await expect(page).toHaveURL(/\/privacidad$/);
  const agreed = page.getByLabel(/la iglesia es la responsable/i);
  await agreed.check();

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Aceptar y continuar' }).click();
  await expect(page.getByRole('main').getByRole('alert').filter({ hasText: 'No se guardó' })).toHaveText(NOT_SAVED);
  await expect(agreed).toBeChecked();

  await context.setOffline(false);
  await page.getByRole('button', { name: 'Aceptar y continuar' }).click();
  await expect(page.getByRole('heading', { name: church.name })).toBeVisible();
});
