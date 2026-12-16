import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { entryLine, openRecord, pickFund } from './ledger-page';
import { registerChurch, signInAndAccept } from './own-church';

const LAST_YEAR = '2025-10-30';

async function fresh(page: Page, testInfo: TestInfo, kind: string) {
  const church = registerChurch(kind, `Rosa ${kind}`, `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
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
