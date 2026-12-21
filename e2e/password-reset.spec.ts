import { randomInt } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { FLAGS } from '../src/domain/flag-registry';
import { createDb } from '../src/server/db';
import { createFlags } from '../src/server/flags';
import { expectNoSidewaysScroll } from './layout';
import { linkIn, mailsTo, nextMailTo } from './mail-log';
import { attemptTag, registerChurch, signInAndAccept } from './own-church';

const owner = createDb(process.env.DATABASE_URL!);
const flags = createFlags(FLAGS);

const setReset = (enabled: boolean) => flags.set(owner, { key: 'password-reset', enabled, operator: 'e2e' });

const ANSWER = 'Si ese correo tiene cuenta en Alfolí, le llegará un enlace en unos minutos.';
const NEW_PASSWORD = 'clave-nueva-segura-456';

const anyIp = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;

const comeFromAnotherConnection = (page: Page) => page.setExtraHTTPHeaders({ 'x-forwarded-for': anyIp() });

test.beforeEach(({ page }) => comeFromAnotherConnection(page));

test.afterAll(async () => {
  await setReset(false);
  await owner.$disconnect();
});

async function askForLink(page: Page, email: string) {
  await page.goto('/olvide-mi-clave');
  await page.getByLabel('Correo').fill(email);
  await page.getByRole('button', { name: 'Enviar el enlace' }).click();
  await expect(page.getByRole('status')).toHaveText(ANSWER);
}

async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Clave', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

test('with the flag off the sign-in does not offer it and its pages do not exist', async ({ page }) => {
  await setReset(false);

  expect((await page.goto('/olvide-mi-clave'))?.status()).toBe(404);
  expect((await page.goto('/clave-nueva/inventado'))?.status()).toBe(404);
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
  await expect(page.getByRole('link', { name: '¿Olvidó su clave?' })).toHaveCount(0);
});

test('a treasurer who forgot the password asks for the link, puts a new one and enters with it', async ({ page, browser }, testInfo) => {
  test.slow();
  await setReset(true);
  const church = registerChurch('Clave', `Ana Clave ${attemptTag(testInfo)}`, attemptTag(testInfo));

  const elsewhere = await browser.newContext();
  const other = await elsewhere.newPage();
  await signInAndAccept(other, church);

  const nobody = `nadie-${church.email}`;
  const before = mailsTo(church.email).length;
  await page.goto('/login');
  await page.getByRole('link', { name: '¿Olvidó su clave?' }).click();
  await expect(page).toHaveURL(/\/olvide-mi-clave$/);
  await expect(page.getByRole('heading', { name: '¿Olvidó su clave?' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByLabel('Correo').fill(church.email);
  await page.getByRole('button', { name: 'Enviar el enlace' }).click();
  await expect(page.getByRole('status')).toHaveText(ANSWER);
  await askForLink(page, nobody);

  const mail = await nextMailTo(church.email, before);
  expect(mail.subject).toBe('Ponga una clave nueva en Alfolí');
  expect(mail.text).toContain('Hola, Ana.');
  expect(mailsTo(nobody)).toEqual([]);
  const link = linkIn(mail);

  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Ponga una clave nueva' })).toBeVisible();
  await page.getByLabel('Clave nueva', { exact: true }).fill('corta');
  await page.getByLabel('Repita la clave nueva').fill('corta');
  await page.getByRole('button', { name: 'Guardar la clave' }).click();
  await expect(page.getByText('La clave nueva debe tener al menos 8 caracteres.')).toBeVisible();
  await page.getByLabel('Clave nueva', { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel('Repita la clave nueva').fill(NEW_PASSWORD);
  const beforeNotice = mailsTo(church.email).length;
  await page.getByRole('button', { name: 'Guardar la clave' }).click();

  await expect(page).toHaveURL(/\/login\?clave=nueva$/);
  const notice = await nextMailTo(church.email, beforeNotice);
  expect(notice.subject).toBe('Su clave de Alfolí cambió');
  expect(notice.text).toMatch(
    /^Hola, Ana\. La clave de su cuenta en Alfolí cambió el \d{1,2} de \p{L}+ de \d{4} a las? \d{1,2}:\d{2} [ap]\. m\. \(hora de Colombia\) y se cerraron sus sesiones abiertas\. Si no fue usted, escriba a alfoli@ejemplo\.test\.$/u,
  );
  await expect(page.getByRole('status')).toHaveText('Su clave cambió. Ingrese con la nueva.');
  await signIn(page, church.email, church.password);
  await expect(page.locator('form').getByRole('alert')).toHaveText('El correo o la clave no coinciden. Revíselos e intente de nuevo.');
  await signIn(page, church.email, NEW_PASSWORD);
  await expect(page.getByRole('heading', { name: church.name })).toBeVisible();
  await page.goto('/bitacora?sobre=usuarios');
  const record = page
    .locator('li, tr')
    .filter({ hasText: church.treasurer })
    .filter({ hasText: /cambió su clave con el enlace del correo/i })
    .filter({ visible: true });
  await expect(record).toHaveCount(1);
  await expect(record).toContainText('Sin datos de la clave');
  await expectNoSidewaysScroll(page);

  await other.goto('/');
  await expect(other).toHaveURL(/\/login$/);
  await elsewhere.close();

  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Este enlace ya no sirve' })).toBeVisible();
  await page.getByRole('link', { name: 'Pedir otro enlace' }).click();
  await expect(page).toHaveURL(/\/olvide-mi-clave$/);
});

test('past the limit for an email the screen says the same, nothing is sent and the last link still works', async ({ page }, testInfo) => {
  test.slow();
  await setReset(true);
  const tag = attemptTag(testInfo);
  const church = registerChurch('Tope de correo', `Ana Tope ${tag}`, tag);
  const neighbour = registerChurch('Vecina del tope', `Eva Vecina ${tag}`, tag);

  const before = mailsTo(church.email).length;
  await askForLink(page, church.email);
  await nextMailTo(church.email, before);
  await askForLink(page, church.email);
  const last = await nextMailTo(church.email, before + 1);
  await askForLink(page, church.email);
  const beforeNeighbour = mailsTo(neighbour.email).length;
  await askForLink(page, neighbour.email);
  await nextMailTo(neighbour.email, beforeNeighbour);

  expect(mailsTo(church.email)).toHaveLength(before + 2);
  await page.goto(linkIn(last));
  await expect(page.getByRole('heading', { name: 'Ponga una clave nueva' })).toBeVisible();
});

test('past the limit for a connection nothing is sent, whatever the email, and another connection still gets the link', async ({ page }, testInfo) => {
  test.slow();
  await setReset(true);
  const tag = attemptTag(testInfo);
  const church = registerChurch('Tope de conexión', `Ana Conexión ${tag}`, tag);

  const before = mailsTo(church.email).length;
  for (const guess of ['uno', 'dos', 'tres', 'cuatro']) await askForLink(page, `${guess}-${church.email}`);
  await askForLink(page, church.email);
  await comeFromAnotherConnection(page);
  await askForLink(page, church.email);
  await nextMailTo(church.email, before);

  expect(mailsTo(church.email)).toHaveLength(before + 1);
});
