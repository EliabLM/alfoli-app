import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { addMember } from './count-page';
import { expectContentToFit, expectNoSidewaysScroll } from './layout';
import { enterAsNewPastor, registerChurch, signInAndAccept } from './own-church';

const NARROW = { width: 360, height: 780 };
const GUTTER = 16;
const LONG_NAME = 'Maria Fernanda de los Angeles Restrepo Villamizar y Ortega Castellanos';

test.use({ viewport: NARROW });

async function enterOwnChurch(page: Page, testInfo: TestInfo, kind: string) {
  const church = registerChurch(kind, 'Rosa Angosta', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await page.goto('/miembros');
  return church;
}

const template = (page: Page) => page.getByRole('link', { name: 'Descargar plantilla de autorización' });

async function expectTemplateWholeWithGutter(page: Page) {
  await expectContentToFit(template(page));
  const box = (await template(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(GUTTER);
  expect(box.x + box.width).toBeLessThanOrEqual(NARROW.width - GUTTER);
}

test('Miembros fits a 360 px phone for the treasurer and the pastor, empty and with names (#294)', async ({ page }, testInfo) => {
  test.slow();
  const church = await enterOwnChurch(page, testInfo, 'Angosta');
  await expect(page.getByRole('heading', { name: 'Agregue a quienes diezman' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectTemplateWholeWithGutter(page);

  await addMember(page, LONG_NAME);
  await addMember(page, 'W'.repeat(80));
  await expectNoSidewaysScroll(page);
  await expectTemplateWholeWithGutter(page);
  await page.screenshot({ path: testInfo.outputPath('miembros-360.png'), fullPage: true });

  await page.setViewportSize({ width: 375, height: 780 });
  await expect(template(page)).toHaveCSS('height', '48px');
  await page.setViewportSize(NARROW);

  await enterAsNewPastor(page, church);
  await page.goto('/miembros');
  await expect(page.getByText('Usted consulta los miembros')).toBeVisible();
  await expect(template(page)).toHaveCount(0);
  await expectNoSidewaysScroll(page);
});

test('a long search with no match keeps Miembros at 360 px (#294)', async ({ page }, testInfo) => {
  await enterOwnChurch(page, testInfo, 'AngostaBusca');
  await addMember(page, LONG_NAME);

  await page.getByRole('searchbox', { name: 'Buscar por nombre o apellido' }).fill('W'.repeat(80));
  await expect(page.getByText('Ningún miembro coincide con la búsqueda.')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('miembros-busqueda-360.png'), fullPage: true });
  await expectNoSidewaysScroll(page);
  const add = (await page.getByRole('button', { name: `Agregar «${'W'.repeat(80)}»` }).boundingBox())!;
  expect(add.x).toBeGreaterThanOrEqual(GUTTER);
  expect(add.x + add.width).toBeLessThanOrEqual(NARROW.width - GUTTER);
});

test('deactivating a member with a long name fits a 360 px phone (#294)', async ({ page }, testInfo) => {
  const name = 'W'.repeat(80);
  await enterOwnChurch(page, testInfo, 'AngostaBaja');
  await addMember(page, name);

  await page.getByRole('button', { name: `Editar ${name}` }).filter({ visible: true }).click();
  await page.getByRole('button', { name: 'Desactivar miembro' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'Desactivar miembro' });
  await expect(confirm).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('miembros-desactivar-360.png') });
  expect(await confirm.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
});
