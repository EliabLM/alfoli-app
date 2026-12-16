import { expect, test } from '@playwright/test';
import { addMember } from './count-page';
import { entryLine, isPhone, openRecord, pickAccount, pickFund } from './ledger-page';
import { goTo } from './navigation';
import { openWithProposal } from './open-reconciliation';
import { attemptTag, registerChurch, signInAndAccept } from './own-church';

const COMPANY = 'Ferretería El Tornillo';

test('empresa: the treasurer creates a company, records its tithe from the Libro and finds it in the acta', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Empresa', 'Rosa Empresa', `${attemptTag(testInfo)} ${Date.now()}`);
  await signInAndAccept(page, church);
  await addMember(page, 'Ana Inventada');

  await page.getByRole('button', { name: 'Agregar miembro' }).filter({ visible: true }).click();
  const create = page.getByRole('dialog', { name: 'Agregar miembro' });
  await create.getByLabel('Nombre como va en el libro').fill(COMPANY);
  await create.getByRole('radio', { name: 'Empresa' }).check({ force: true });
  await create.getByRole('button', { name: 'Agregar miembro' }).click();
  const row = entryLine(page, COMPANY);
  await expect(row).toContainText('Empresa');

  await page.goto('/miembros?buscar=tornillo');
  await expect(row).toContainText('Empresa');
  await expect(entryLine(page, 'Ana Inventada')).toHaveCount(0);

  await page.goto('/libro');
  const form = await openRecord(page, 'Ingreso');
  await pickFund(form, 'Diezmo');
  await form.getByLabel('Miembro que diezma').fill('tornillo');
  const option = form.getByRole('option', { name: new RegExp(COMPANY) });
  await expect(option).toContainText('· empresa');
  await option.click();
  await form.getByLabel('Monto').pressSequentially('180000');
  await pickAccount(form, 'Efectivo');
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(form.getByRole('status')).toHaveText(/Ingreso guardado/);
  await form.getByRole('button', { name: 'Cerrar sin guardar' }).click();
  await expect(form).toHaveCount(0);
  await expect(entryLine(page, COMPANY)).toContainText('$180.000');

  await goTo(page, 'Miembros');
  await expect(row).toContainText(isPhone(page) ? 'Empresa · 1 diezmo' : /Empresa\s*1/);

  await goTo(page, 'Conciliar');
  await openWithProposal(page);
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(open).toHaveCount(0);
  await page.getByRole('region', { name: 'Conciliaciones cerradas' }).getByRole('link', { name: /Ver acta/ }).first().click();
  const tithes = page.getByRole('region', { name: 'Diezmos', exact: true });
  await expect(tithes.getByRole('listitem')).toContainText([COMPANY]);
  await expect(tithes).toContainText('$180.000');
});
