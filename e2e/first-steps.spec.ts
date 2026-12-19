import { expect, test, type Page } from '@playwright/test';
import { findChurchOfUser } from '../src/server/churches';
import { createDb } from '../src/server/db';
import { flags } from '../src/server/flags';
import { goTo } from './navigation';
import { expectNoSidewaysScroll } from './layout';
import { attemptTag, enterAsNewPastor, registerChurch, signInAndAccept } from './own-church';

const owner = createDb(process.env.DATABASE_URL!);

async function prepare(kind: string, tag: string, on: ('first-steps' | 'church-details' | 'envelope-legend')[] = ['first-steps', 'church-details', 'envelope-legend']) {
  const church = registerChurch(kind, 'Ana Guía', tag);
  const user = await owner.user.findUniqueOrThrow({ where: { email: church.email }, select: { id: true } });
  const churchId = (await findChurchOfUser(owner, user.id))!.id;
  for (const key of on) await flags.set(owner, { key, enabled: true, churchId, operator: 'e2e' });
  return church;
}

const guide = (page: Page) => page.getByRole('region', { name: 'Primeros pasos' });

const home = (page: Page) => goTo(page, 'Inicio');

test.afterAll(async () => {
  await owner.$disconnect();
});

test('a new church sees the four steps unmarked, and each one is marked when it is done', async ({ page }, testInfo) => {
  test.slow();
  const church = await prepare('guia', attemptTag(testInfo));
  await signInAndAccept(page, church);

  await expect(guide(page).getByRole('heading', { name: 'Primeros pasos', level: 2 })).toBeVisible();
  await expect(guide(page)).toContainText('0 de 4 hechos. Cada uno se marca solo cuando lo hace.');
  await expect(guide(page).getByRole('listitem')).toHaveCount(4);
  await expect(guide(page).getByRole('link')).toHaveCount(4);
  await expectNoSidewaysScroll(page);

  await guide(page).getByRole('link', { name: 'Cargar saldos' }).click();
  await expect(page).toHaveURL(/\/conciliacion$/);
  await page.getByRole('button', { name: 'Cargar saldos iniciales' }).click();
  const balances = page.getByRole('region', { name: 'Saldos iniciales' });
  await balances.getByRole('group', { name: 'General', exact: true }).getByLabel('Efectivo').pressSequentially('500000');
  await balances.getByRole('button', { name: 'Guardar saldos iniciales' }).click();
  await expect(balances.getByRole('status')).toHaveText('Guardado');
  await home(page);
  await expect(guide(page)).toContainText('1 de 4 hechos');
  await expect(guide(page).getByRole('link', { name: 'Cargar saldos' })).toHaveCount(0);

  await guide(page).getByRole('link', { name: 'Invitar' }).click();
  await expect(page).toHaveURL(/\/equipo$/);
  await page.getByRole('button', { name: 'Invitar a un pastor' }).filter({ visible: true }).click();
  const invite = page.getByRole('dialog', { name: 'Invitar a un pastor' });
  await invite.getByLabel('Correo del pastor').fill(`pastor-de-${church.email}`);
  await invite.getByRole('button', { name: 'Crear invitación' }).click();
  await page.getByRole('dialog', { name: 'Invitación lista' }).getByRole('button', { name: 'Listo' }).click();
  await home(page);
  await expect(guide(page)).toContainText('2 de 4 hechos');

  await guide(page).getByRole('link', { name: 'Completar' }).click();
  await expect(page).toHaveURL(/\/iglesia$/);
  await page.getByLabel('Ciudad').fill('Pereira');
  await page.getByLabel('Dirección').fill('Carrera 1 # 2-3');
  await page.getByLabel('Teléfono').fill('606 555 0100');
  await page.getByLabel('Correo', { exact: true }).fill('iglesia@ejemplo.test');
  await page.getByLabel('Representante legal o pastor responsable').fill('Pastor Ejemplo');
  await page.getByLabel('Contacto para consultas y reclamos (opcional)').fill('tesoreria@ejemplo.test');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('status')).toHaveText(/Se guardaron los datos de la iglesia\./);
  await home(page);
  await expect(guide(page)).toContainText('3 de 4 hechos');

  await guide(page).getByRole('link', { name: 'Descargar' }).click();
  await expect(page).toHaveURL(/\/leyenda$/);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar texto' }).click()]);
  await download.path();
  await home(page);
  await expect(guide(page)).toContainText('4 de 4 hechos');
  await expect(guide(page)).toContainText('Listo: su iglesia ya está lista para la primera reunión. Puede cerrar esta guía.');
  await expect(guide(page).getByRole('link')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
});

test('closing the guide removes it for good and leaves it in the log', async ({ page }, testInfo) => {
  test.slow();
  const church = await prepare('guiacierre', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await expect(guide(page)).toBeVisible();

  await guide(page).getByRole('button', { name: 'Cerrar la guía de primeros pasos' }).click();

  await expect(page.getByRole('status')).toHaveText('Cerró la guía. No volverá a aparecer.');
  await expect(guide(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: church.name })).toBeVisible();
  await expect(guide(page)).toHaveCount(0);
  await goTo(page, 'Libro');
  await home(page);
  await expect(guide(page)).toHaveCount(0);

  await goTo(page, 'Bitácora');
  await expect(page.getByRole('main').getByText('cerró la guía de primeros pasos').filter({ visible: true }).first()).toBeVisible();
});

test('a pastor does not see the guide', async ({ page }, testInfo) => {
  test.slow();
  const church = await prepare('guiapastor', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await expect(guide(page)).toBeVisible();

  await enterAsNewPastor(page, church);

  await expect(page.getByRole('heading', { name: church.name })).toBeVisible();
  await expect(guide(page)).toHaveCount(0);
  await expect(page.getByText('Primeros pasos')).toHaveCount(0);
});

test('with the flag off, Inicio has no guide', async ({ page }, testInfo) => {
  test.slow();
  const church = await prepare('guiaapagada', attemptTag(testInfo), []);
  await signInAndAccept(page, church);

  await expect(page.getByRole('heading', { name: 'Para la próxima reunión' })).toBeVisible();
  await expect(guide(page)).toHaveCount(0);
});
