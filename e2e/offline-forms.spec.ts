import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { showPart } from './count-page';
import { openRecord, pickFund } from './ledger-page';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';
import { openWithProposal } from './open-reconciliation';

const NOT_SAVED = 'No se guardó. Revise la conexión e intente de nuevo.';
const UNSURE = 'No sabemos si se guardó. Cuando vuelva la conexión, guárdelo otra vez sin cerrar este formulario: no quedará repetido. Si lo cerró o recargó la página, revise primero si ya aparece.';
const CLOSE_UNKNOWN = 'No sabemos si la conciliación se cerró. Cuando vuelva la conexión, recargue la página para comprobarlo.';

async function fresh(page: Page, testInfo: TestInfo, kind: string) {
  const church = registerChurch(kind, `Rosa ${kind}`, `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await goTo(page, 'Conciliar');
}

async function openMeeting(page: Page) {
  await openWithProposal(page);
  const distribution = page.getByRole('region', { name: 'Reparto', exact: true });
  await expect(distribution.getByRole('button', { name: 'Agregar' })).toBeEnabled();
  return distribution;
}

test('sin conexión, abrir avisa y deja la pantalla', async ({ page, context }, testInfo) => {
  await fresh(page, testInfo, 'SinAbrir');
  const open = page.getByRole('button', { name: 'Abrir conciliación' });
  await expect(open).toBeVisible();

  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Abrir conciliación' });
  await context.setOffline(true);
  await dialog.getByRole('button', { name: 'Abrir' }).click();
  await expect(dialog.getByText('No se abrió. Revise la conexión e intente de nuevo.')).toBeVisible();

  await context.setOffline(false);
  await dialog.getByRole('button', { name: 'Abrir' }).click();
  await expect(page.getByRole('region', { name: /conciliación abierta/i })).toBeVisible();
});

test('sin conexión, los saldos iniciales avisan y conservan lo escrito', async ({ page, context }, testInfo) => {
  await fresh(page, testInfo, 'SinSaldosForm');
  await page.getByRole('button', { name: 'Cargar saldos iniciales' }).click();
  const balances = page.getByRole('region', { name: 'Saldos iniciales' });
  const cash = balances.getByRole('group', { name: 'General', exact: true }).getByLabel('Efectivo');
  const save = balances.getByRole('button', { name: 'Guardar saldos iniciales' });
  await expect(save).toBeEnabled();
  await cash.pressSequentially('500000');

  await context.setOffline(true);
  await save.click();
  await expect(balances.getByRole('alert')).toHaveText(NOT_SAVED);
  await expect(cash).toHaveValue('500.000');

  await context.setOffline(false);
  await save.click();
  await expect(balances.getByTestId('opening-total')).toHaveText('$500.000');
});

test('sin conexión, el sobre y la plata real avisan y conservan lo escrito', async ({ page, context }, testInfo) => {
  await fresh(page, testInfo, 'SinSobre');
  await openMeeting(page);
  const envelopes = page.getByRole('region', { name: 'Sobres' });
  await envelopes.getByRole('checkbox', { name: 'Anónimo' }).check();
  await envelopes.getByLabel('Monto').pressSequentially('5000');

  await context.setOffline(true);
  await envelopes.getByRole('button', { name: 'Guardar sobre' }).click();
  await expect(envelopes.getByRole('alert')).toHaveText(UNSURE);
  await expect(envelopes.getByLabel('Monto')).toHaveValue('5.000');
  await expect(envelopes.getByRole('checkbox', { name: 'Anónimo' })).toBeChecked();

  await showPart(page, 'Plata real');
  const cash = page.getByRole('region', { name: 'Plata real' }).getByRole('group', { name: 'Efectivo' });
  await cash.getByLabel('Efectivo que tienen los pastores').pressSequentially('4000');
  await cash.getByLabel('Nota de la diferencia').fill('Nota inventada');
  await cash.getByRole('button', { name: 'Guardar' }).click();
  await expect(cash.getByRole('alert')).toHaveText(NOT_SAVED);
  await expect(cash.getByLabel('Efectivo que tienen los pastores')).toHaveValue('4.000');
  await expect(cash.getByLabel('Nota de la diferencia')).toHaveValue('Nota inventada');

  await context.setOffline(false);
  await cash.getByRole('button', { name: 'Guardar' }).click();
  await expect(cash.getByRole('status')).toHaveText('Guardado');
});

test('sin conexión, «Crear fondo» desde el reparto avisa y conserva lo escrito', async ({ page, context }, testInfo) => {
  await fresh(page, testInfo, 'SinFondo');
  const distribution = await openMeeting(page);
  await distribution.getByRole('button', { name: 'Crear fondo' }).click();
  const dialog = page.getByRole('dialog', { name: 'Crear fondo' });
  await dialog.getByLabel('Nombre').fill('Fondo inventado');

  await context.setOffline(true);
  await dialog.getByRole('button', { name: 'Crear fondo' }).click();
  await expect(dialog.getByRole('alert').filter({ hasText: 'No se creó' })).toHaveText(
    'No se creó el fondo. Revise la conexión e intente de nuevo.',
  );
  await expect(dialog.getByLabel('Nombre')).toHaveValue('Fondo inventado');

  await context.setOffline(false);
  await dialog.getByRole('button', { name: 'Crear fondo' }).click();
  await expect(distribution.getByRole('group', { name: 'Fondo inventado' })).toBeVisible();
});

test('si la respuesta del cierre se pierde, no dice que no se cerró', async ({ page }, testInfo) => {
  await fresh(page, testInfo, 'SinCierre');
  await openMeeting(page);
  await page.getByRole('checkbox', { name: /Rosa SinCierre/ }).check();
  await page.getByRole('button', { name: 'Cerrar conciliación' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Cerrar conciliación' });

  await page.route('**/conciliacion', async (route) => {
    if (!route.request().headers()['next-action']) return route.fallback();
    await route.fetch();
    await route.abort('internetdisconnected');
  });
  await dialog.getByRole('button', { name: 'Cerrar' }).click();
  await expect(dialog.getByRole('alert')).toHaveText(CLOSE_UNKNOWN);

  await page.unrouteAll();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sin conciliación en curso' })).toBeVisible();
});

test('sin conexión, registrar y corregir en el Libro avisan y conservan lo escrito', async ({ page, context }, testInfo) => {
  await fresh(page, testInfo, 'SinRegistro');
  await goTo(page, 'Libro');
  const form = await openRecord(page, 'Ingreso');
  await form.getByLabel('Monto').pressSequentially('100000');
  await pickFund(form, 'Ofrenda');
  await form.getByLabel('Concepto').fill('Ofrenda inventada');

  await context.setOffline(true);
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(form.getByRole('alert')).toHaveText(UNSURE);
  await expect(form.getByLabel('Concepto')).toHaveValue('Ofrenda inventada');

  await context.setOffline(false);
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(form).toHaveCount(0);

  await page.getByRole('link', { name: 'Editar Ofrenda inventada' }).filter({ visible: true }).click();
  const concept = page.getByLabel('Concepto');
  await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeVisible();
  await concept.fill('Ofrenda corregida');

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'No se guardó' })).toHaveText(NOT_SAVED);
  await expect(concept).toHaveValue('Ofrenda corregida');
});
