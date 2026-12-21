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
  await page.getByRole('button', { name: 'Guardar la clave' }).click();

  await expect(page).toHaveURL(/\/login\?clave=nueva$/);
  await expect(page.getByRole('status')).toHaveText('Su clave cambió. Ingrese con la nueva.');
  await signIn(page, church.email, church.password);
  await expect(page.locator('form').getByRole('alert')).toHaveText('El correo o la clave no coinciden. Revíselos e intente de nuevo.');
  await signIn(page, church.email, NEW_PASSWORD);
  await expect(page.getByRole('heading', { name: church.name })).toBeVisible();

  await other.goto('/');
  await expect(other).toHaveURL(/\/login$/);
  await elsewhere.close();

  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Este enlace ya no sirve' })).toBeVisible();
  await page.getByRole('link', { name: 'Pedir otro enlace' }).click();
  await expect(page).toHaveURL(/\/olvide-mi-clave$/);
});
