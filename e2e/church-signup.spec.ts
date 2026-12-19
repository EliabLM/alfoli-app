import { expect, test, type Page } from '@playwright/test';
import { FLAGS } from '../src/domain/flag-registry';
import { localDate, longDayLabel } from '../src/domain/time';
import { activateChurch } from '../src/server/church-activation';
import { findChurchOfUser } from '../src/server/churches';
import { createDb } from '../src/server/db';
import { createFlags } from '../src/server/flags';
import { expectNoSidewaysScroll } from './layout';
import { TEST_CHURCH } from './fixtures';
import { attemptTag } from './own-church';

const owner = createDb(process.env.DATABASE_URL!);
const flags = createFlags(FLAGS);

const setSignup = (enabled: boolean) => flags.set(owner, { key: 'church-signup', enabled, operator: 'e2e' });
const setLegalTexts = (enabled: boolean) => flags.set(owner, { key: 'legal-texts', enabled, operator: 'e2e' });

test.afterAll(async () => {
  await setSignup(false);
  await setLegalTexts(false);
  await owner.$disconnect();
});

function details(tag: string) {
  return {
    church: `Iglesia Registro ${tag}`,
    email: `tesorero-registro-${tag}@ejemplo.test`,
    treasurer: `Ana Registro ${tag}`,
    password: 'clave-segura-123',
  };
}

async function fill(page: Page, data: ReturnType<typeof details>, email = data.email) {
  await page.getByLabel('Nombre de la iglesia', { exact: true }).fill(data.church);
  await page.getByLabel('Ciudad', { exact: true }).fill('Ciudad de Prueba');
  await page.getByLabel('Teléfono', { exact: true }).fill('300 000 0000');
  await page.getByLabel('Dirección', { exact: true }).fill('Calle 1 # 2-3');
  await page.getByLabel('Correo de la iglesia', { exact: true }).fill('iglesia@ejemplo.test');
  await page.getByLabel('Representante legal o pastor responsable', { exact: true }).fill('Pastor Ejemplo');
  await page.getByLabel('Su nombre', { exact: true }).fill(data.treasurer);
  await page.getByLabel('Su correo', { exact: true }).fill(email);
  await page.getByLabel('Clave', { exact: true }).fill(data.password);
}

test('with the flag off the registration page does not exist and the sign-in does not offer it', async ({ page }) => {
  await setSignup(false);

  const response = await page.goto('/registro');
  expect(response?.status()).toBe(404);

  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Registrar una iglesia' })).toHaveCount(0);
});

test('a church registers itself, waits in review and enters Inicio once it is activated', async ({ page }, testInfo) => {
  test.slow();
  await setLegalTexts(true);
  await setSignup(true);
  const data = details(attemptTag(testInfo));

  await page.goto('/login');
  await expect(page.getByRole('link', { name: 'Términos de servicio' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Registrar una iglesia' }).click();
  await expect(page).toHaveURL(/\/registro$/);
  await expect(page.getByRole('heading', { name: 'Registre su iglesia' })).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(3);
  await expectNoSidewaysScroll(page);

  await fill(page, data, TEST_CHURCH.treasurer.email);
  await page.getByRole('button', { name: 'Leer: Términos y contrato' }).click();
  const reader = page.getByRole('dialog');
  await expect(reader).toContainText(data.church);
  await expect(reader).toContainText('Pastor Ejemplo');
  await reader.getByRole('button', { name: 'Volver' }).click();
  await page.getByRole('checkbox').first().check();
  await page.getByRole('checkbox').nth(2).check();
  await page.getByRole('button', { name: 'Registrar la iglesia' }).click();

  await expect(page.getByText('Falta: marcar el aviso de Alfolí.')).toBeVisible();
  await expect(page.getByText('Marque esta casilla para terminar.')).toHaveCount(1);
  await expect(page.getByLabel('Nombre de la iglesia', { exact: true })).toHaveValue(data.church);
  await expect(page.getByLabel('Clave', { exact: true })).toHaveValue(data.password);
  await expect(page).toHaveURL(/\/registro$/);
  await expectNoSidewaysScroll(page);

  await page.getByRole('checkbox').nth(1).check();
  await expect(page.getByText('Marque esta casilla para terminar.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Registrar la iglesia' }).click();
  await expect(page.getByText('Falta: usar otro correo.')).toBeVisible();
  await expect(page.getByText('Ese correo ya tiene cuenta en Alfolí. Entre con él o use otro.')).toBeVisible();
  await expect(page.getByLabel('Su correo', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  for (const box of await page.getByRole('checkbox').all()) await expect(box).toBeChecked();
  await expect(page).toHaveURL(/\/registro$/);
  await expectNoSidewaysScroll(page);

  await page.getByLabel('Su correo', { exact: true }).fill(data.email);
  await page.getByRole('button', { name: 'Registrar la iglesia' }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Su iglesia está en revisión' })).toBeVisible();
  await expect(page.getByText(`Registramos ${data.church} el ${longDayLabel(localDate(new Date()))}.`)).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Principal' })).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  await page.getByRole('button', { name: 'Revisar de nuevo' }).click();
  await expect(page.getByRole('heading', { name: 'Su iglesia está en revisión' })).toBeVisible();

  const { churchId } = await ownerChurch(data.email);
  await activateChurch(owner, { churchId, operator: 'e2e' });
  await page.getByRole('button', { name: 'Revisar de nuevo' }).click();

  await expect(page.getByRole('heading', { name: data.church })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Principal' })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

async function ownerChurch(email: string): Promise<{ churchId: string }> {
  const user = await owner.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  return { churchId: (await findChurchOfUser(owner, user.id))!.id };
}
