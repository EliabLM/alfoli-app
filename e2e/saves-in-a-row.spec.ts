import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { createDb } from '../src/server/db';
import { showPart } from './count-page';
import { entryLine, openRecord, pickFund } from './ledger-page';
import { registerChurch, signInAndAccept } from './own-church';
import { slowAnswers } from './slow-answers';
import { openWithProposal } from './open-reconciliation';

const LAST_YEAR = '2025-10-30';
const UNSURE = 'No sabemos si se guardó.';

async function fresh(page: Page, testInfo: TestInfo, kind: string) {
  const church = registerChurch(kind, `Rosa ${kind}`, `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  return church;
}

async function ageSession(email: string) {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    const days = (count: number) => new Date(Date.now() + count * 24 * 60 * 60 * 1000);
    await db.session.updateMany({ where: { userId: id }, data: { createdAt: days(-3), updatedAt: days(-3), expiresAt: days(4) } });
  } finally {
    await db.$disconnect();
  }
}

async function tithe(form: Locator, amount: string) {
  await form.getByRole('checkbox', { name: 'Anónimo' }).check();
  await form.getByLabel('Monto').fill(amount);
}

const saveButton = (form: Locator) => form.getByRole('button', { name: /^Guarda(r ingreso|ndo…)$/ });

async function saveAndGoOn(form: Locator) {
  await saveButton(form).click();
  await expect(form.getByLabel('Monto')).toHaveValue('');
  await expect(saveButton(form)).toHaveText('Guardar ingreso');
  await expect(saveButton(form)).toBeEnabled();
}

const lines = (page: Page) => entryLine(page, 'Diezmo anónimo').filter({ visible: true });

test('varios diezmos seguidos, con fecha de otro año y un miembro recién creado (issue 338)', async ({ page }, testInfo) => {
  test.slow();
  await fresh(page, testInfo, 'VariosSeguidos');
  await page.goto('/libro');
  const form = await openRecord(page, 'Ingreso');
  await pickFund(form, 'Diezmo');
  await form.getByLabel('Fecha', { exact: true }).fill(LAST_YEAR);

  for (const amount of ['11000', '12000', '13000']) {
    await tithe(form, amount);
    await saveAndGoOn(form);
  }

  await form.getByLabel('Miembro que diezma').fill('Marta Inventada');
  await form.getByRole('option', { name: 'Crear «Marta Inventada»' }).click();
  await page.getByRole('dialog', { name: 'Nuevo miembro' }).getByRole('button', { name: 'Crear miembro' }).click();
  await expect(form.getByLabel('Monto')).toBeFocused();
  await form.getByLabel('Monto').fill('14000');
  await saveAndGoOn(form);

  await tithe(form, '15000');
  await saveAndGoOn(form);
  await expect(form.getByLabel('Fecha', { exact: true })).toHaveValue(LAST_YEAR);
  await page.goto('/libro');
  await expect(lines(page)).toHaveCount(4);
  await expect(entryLine(page, 'Marta Inventada').filter({ visible: true })).toHaveCount(1);
});

test('un guardado sin respuesta avisa, conserva lo escrito y al repetirlo no duplica (issue 338)', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await fresh(page, testInfo, 'SinRespuesta');
  const answers = await slowAnswers(page);
  try {
    await answers.open('/libro');
    const form = await openRecord(page, 'Ingreso');
    await pickFund(form, 'Diezmo');
    await form.getByLabel('Fecha', { exact: true }).fill(LAST_YEAR);
    await tithe(form, '21000');

    answers.holdNext('answer');
    await saveButton(form).click();
    await expect(saveButton(form)).toHaveText('Guardando…');
    await expect(form.getByRole('alert')).toContainText(UNSURE, { timeout: 30_000 });
    await expect(saveButton(form)).toHaveText('Guardar ingreso');
    await expect(form.getByLabel('Monto')).toHaveValue('21.000');
    await expect(form.getByRole('checkbox', { name: 'Anónimo' })).toBeChecked();
    await expect(form.getByLabel('Fecha', { exact: true })).toHaveValue(LAST_YEAR);
    await page.screenshot({ path: testInfo.outputPath('sin-respuesta.png') });

    await saveAndGoOn(form);
    await answers.open('/libro');
    await expect(lines(page)).toHaveCount(1);
  } finally {
    answers.close();
  }
});

test('si la respuesta llega y la página no termina de llegar, el botón vuelve y se puede seguir (issue 338)', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const church = await fresh(page, testInfo, 'PaginaAMedias');
  const answers = await slowAnswers(page);
  try {
    await answers.open('/libro');
    const form = await openRecord(page, 'Ingreso');
    await pickFund(form, 'Diezmo');
    await tithe(form, '31000');
    await ageSession(church.email);

    answers.holdNext('page');
    await saveAndGoOn(form);
    await tithe(form, '32000');
    await saveAndGoOn(form);
    await answers.open('/libro');
    await expect(lines(page)).toHaveCount(2);
  } finally {
    answers.close();
  }
});

test('volver a la pestaña mientras se corrige el efectivo contado, o al repetirlo sin respuesta, no lo pierde (issue 338)', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await fresh(page, testInfo, 'VolverALaPestana');
  const answers = await slowAnswers(page);
  const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  try {
    await answers.open('/conciliacion');
    await openWithProposal(page);
    await showPart(page, 'Efectivo contado');
    const form = page.getByRole('form', { name: 'Efectivo contado' });
    const button = form.getByRole('button', { name: /^Guarda(r efectivo contado|ndo…)$/ });
    await form.getByLabel('Billetes contados').fill('40000');
    await button.click();
    await expect(page.getByTestId('counted-cash-amount')).toHaveText('$40.000');

    await answers.open('/conciliacion');
    await page.waitForLoadState('networkidle');
    await showPart(page, 'Efectivo contado');
    await page.getByRole('region', { name: 'Efectivo contado' }).getByRole('button', { name: 'Corregir' }).click();
    await form.getByLabel('Billetes contados').fill('41000');

    answers.holdNext('answer');
    await button.click();
    await expect(button).toHaveText('Guardando…');
    await comeBack();
    await expect(form.getByRole('alert')).toContainText('El servidor no respondió a tiempo.', { timeout: 30_000 });
    await expect(button).toHaveText('Guardar efectivo contado');
    await expect(form.getByLabel('Billetes contados')).toHaveValue('41.000');

    await button.click();
    await comeBack();
    await expect(form).toHaveCount(0);

    await answers.open('/conciliacion');
    await showPart(page, 'Efectivo contado');
    await expect(page.getByTestId('counted-cash-amount')).toHaveText('$41.000');
  } finally {
    answers.close();
  }
});
