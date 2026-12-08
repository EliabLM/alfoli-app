import { expect, test, type Locator, type Page } from '@playwright/test';
import { addMember } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { entryLine, openRecord, pickFund } from './ledger-page';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

/** Spec 113, stories 9 to 15: a new member without leaving the register. */

const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'Nuevo miembro' });

/** Types a name nobody has and opens the dialog from the keyboard. */
async function createFrom(page: Page, form: Locator, typed: string) {
  const search = form.getByLabel('Miembro que diezma');
  await search.focus();
  await page.keyboard.type(typed);
  await expect(form.getByRole('option', { selected: true })).toHaveText(`Crear «${typed}»`);
  await page.keyboard.press('Enter');
  const dialog = dialogOf(page);
  await expect(dialog.getByLabel('Nombre como va en el libro')).toHaveValue(typed);
  await expect(dialog.getByLabel('Nombre como va en el libro')).toBeFocused();
  await expect(dialog.getByRole('radio', { name: 'Persona' })).toBeChecked();
  return dialog;
}

/** Light and dark, for the pull request. */
async function bothThemes(page: Page, path: (name: string) => string, name: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: path(`${name}-${colorScheme}.png`) });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

test('miembro nuevo en los sobres: created and given its tithe without leaving the count', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Modal', 'Rosa Modal', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await addMember(page, 'Galvis Mora');
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const envelopes = page.getByRole('region', { name: 'Sobres' });
  const search = envelopes.getByLabel('Miembro que diezma');

  const dialog = await createFrom(page, envelopes, 'Ríos Patiño');
  // Cancelling goes back to the search with what was typed.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('Ríos Patiño');
  await bothThemes(page, (file) => testInfo.outputPath(file), 'crear-opcion');

  await page.keyboard.press('Enter');
  await expectNoSidewaysScroll(page);
  await bothThemes(page, (file) => testInfo.outputPath(file), 'modal-nuevo');
  await dialog.getByLabel('Nombre como va en el libro').fill('Ríos Patiño 2');
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('alert')).toHaveText('El nombre no puede llevar números.');
  await bothThemes(page, (file) => testInfo.outputPath(file), 'modal-error');
  await dialog.getByLabel('Nombre como va en el libro').fill('Ríos Patiño');
  await dialog.getByRole('radio', { name: 'Familia' }).check({ force: true });
  await dialog.getByRole('button', { name: 'Crear miembro' }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Miembro creado y elegido.' })).toBeVisible();
  await expect(envelopes.getByLabel('Monto')).toBeFocused();
  await page.keyboard.type('90000');
  await page.keyboard.press('Enter');
  await expect(envelopes.getByRole('listitem').filter({ hasText: 'Ríos Patiño' })).toContainText('$90.000');
  await expect(envelopes.getByTestId('envelopes-total')).toHaveText('$90.000');
  await expect(search).toBeFocused();

  // It is found for the next envelope.
  await page.keyboard.type('patiño');
  await expect(envelopes.getByRole('option', { name: /Ríos Patiño/ })).toContainText('familia');
  await expect(envelopes.getByRole('option', { name: /^Crear / })).toHaveCount(0);
  await search.fill('');

  // The name of an active member is not repeated: the dialog offers to choose it.
  const repeated = await createFrom(page, envelopes, 'Galvis Moran');
  await repeated.getByLabel('Nombre como va en el libro').fill('galvis mora');
  await repeated.getByRole('button', { name: 'Crear miembro' }).click();
  await expect(repeated.getByRole('alert')).toContainText('Ya hay un miembro con ese nombre: Galvis Mora');
  await bothThemes(page, (file) => testInfo.outputPath(file), 'modal-repetido');
  await repeated.getByRole('button', { name: 'Elegir a Galvis Mora' }).click();
  await expect(repeated).toHaveCount(0);
  await expect(envelopes.getByLabel('Monto')).toBeFocused();

  // The new one is in the catalog and in the log, as one created in Miembros.
  await goTo(page, 'Miembros');
  await expect(page.getByRole('listitem').or(page.getByRole('row')).filter({ hasText: 'Ríos Patiño' })).toContainText('Familia');
  await goTo(page, 'Bitácora');
  const added = page.getByRole('main').getByRole('listitem').or(page.getByRole('row')).filter({ hasText: 'agregó un miembro' });
  await expect(added.filter({ hasText: 'Ríos Patiño' })).toHaveCount(1);
});

test('miembro nuevo en Nuevo ingreso: the panel stays open and the tithe is saved', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('ModalLibro', 'Rosa Ingreso', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await page.goto('/libro');
  const form = await openRecord(page, 'Ingreso');
  await pickFund(form, 'Diezmos');

  await createFrom(page, form, 'Marta Inventada');
  // Escape closes only the dialog, not the panel.
  await page.keyboard.press('Escape');
  await expect(dialogOf(page)).toHaveCount(0);
  await expect(form).toBeVisible();
  await expect(form.getByLabel('Miembro que diezma')).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(dialogOf(page).getByLabel('Nombre como va en el libro')).toHaveValue('Marta Inventada');
  await bothThemes(page, (file) => testInfo.outputPath(file), 'modal-ingreso');
  await page.keyboard.press('Enter');
  await expect(dialogOf(page)).toHaveCount(0);
  await expect(form.getByLabel('Monto')).toBeFocused();
  await page.keyboard.type('40000');
  await page.keyboard.press('Enter');
  await expect(form.getByRole('status').filter({ hasText: 'Ingreso guardado.' })).toBeVisible();
  await expect(form.getByLabel('Miembro que diezma')).toBeFocused();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
  await expect(entryLine(page, 'Marta Inventada')).toContainText('$40.000');
});

test('miembro nuevo con más de 80 caracteres: refused whole in the dialog, never cut (#138)', async ({ page }, testInfo) => {
  const church = registerChurch('ModalLargo', 'Rosa Largo', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await page.goto('/libro');
  const form = await openRecord(page, 'Ingreso');
  await pickFund(form, 'Diezmos');
  const dialog = await createFrom(page, form, 'Marta Inventada');
  const field = dialog.getByLabel('Nombre como va en el libro');
  const long = `Marta ${'a'.repeat(75)}`; // 81 characters

  await field.fill(long);
  await expect(field).toHaveValue(long);
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('alert')).toHaveText('El nombre puede tener hasta 80 caracteres.');
  await expect(field).toHaveValue(long);
  await expectNoSidewaysScroll(page);
  await bothThemes(page, (file) => testInfo.outputPath(file), 'modal-largo');

  // Nobody was created.
  await page.goto('/miembros');
  await expect(page.getByRole('heading', { name: 'Agregue a quienes diezman' })).toBeVisible();
});
