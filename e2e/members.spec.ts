import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { goTo } from './navigation';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

/** Adds a member through the form and waits for the list to show it. */
async function addMember(page: Page, name: string, type: 'Persona' | 'Familia') {
  await page.getByRole('button', { name: /^Agregar (el primer )?miembro$/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Agregar miembro' });
  await dialog.getByLabel('Nombre como va en el libro').fill(name);
  await dialog.getByRole('radio', { name: type }).check({ force: true });
  await dialog.getByRole('button', { name: 'Agregar miembro' }).click();
  await expect(page.getByRole('status')).toHaveText(/Miembro agregado/);
  await expect(rowOf(page, name)).toBeVisible();
}

/** A member's row: an item of the list on a phone, a row of the table on a laptop. */
const rowOf = (page: Page, name: string) =>
  page.getByRole('listitem').or(page.getByRole('row')).filter({ hasText: name });

test('the treasurer creates, searches while typing, edits and deactivates a member', async ({ page }, testInfo) => {
  // Both projects (laptop and celular) share one database: one name each.
  const tag = testInfo.project.name.replace(/\W+/g, '');
  const family = `Zarate${tag} Lozano`;
  const person = `Quintero${tag} Ana`;
  await signIn(page);

  await goTo(page, 'Miembros');
  await expect(page.getByRole('heading', { name: 'Miembros', level: 1 })).toBeVisible();

  await addMember(page, family, 'Familia');
  await addMember(page, person, 'Persona');
  await expect(rowOf(page, family)).toContainText('Familia');

  // The list narrows with each letter, whatever the capitals and accents.
  const search = page.getByLabel('Buscar miembro');
  await search.pressSequentially('zarat');
  await expect(rowOf(page, family)).toBeVisible();
  await expect(rowOf(page, person)).toHaveCount(0);
  await search.fill(`QUINTERO${tag}`.toLowerCase());
  await expect(rowOf(page, person)).toBeVisible();
  await expect(rowOf(page, family)).toHaveCount(0);
  await search.fill('no existe ninguno asi');
  await expect(page.getByText('Ningún miembro se llama «no existe ninguno asi»')).toBeVisible();
  await search.fill('');

  // Edit the name and the type.
  await rowOf(page, person).getByRole('button', { name: 'Editar' }).click();
  const dialog = page.getByRole('dialog', { name: 'Editar miembro' });
  await dialog.getByLabel('Nombre como va en el libro').fill(`${person} Mora`);
  await dialog.getByRole('radio', { name: 'Familia' }).check({ force: true });
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('status')).toHaveText(/Cambios guardados/);
  await expect(rowOf(page, `${person} Mora`)).toContainText('Familia');

  // Deactivate asks first; the member leaves Activos and shows in Desactivados.
  await rowOf(page, `${person} Mora`).getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('button', { name: 'Desactivar miembro' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'Desactivar miembro' });
  await expect(confirm).toContainText('Sus diezmos anteriores siguen en el libro');
  await confirm.getByRole('button', { name: 'Desactivar' }).click();
  await expect(page.getByRole('status')).toHaveText(/Miembro desactivado/);
  await expect(rowOf(page, `${person} Mora`)).toHaveCount(0);
  await page.getByRole('tab', { name: /Desactivados/ }).click();
  await expect(rowOf(page, `${person} Mora`)).toBeVisible();
  await expect(page.getByText('no aparece al registrar un diezmo nuevo')).toBeVisible();

  // Members are never deleted; the treasurer activates it again.
  await expect(page.getByRole('button', { name: 'Borrar' })).toHaveCount(0);
  await rowOf(page, `${person} Mora`).getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('button', { name: 'Volver a activar' }).click();
  await expect(page.getByRole('status')).toHaveText(/Miembro activado de nuevo/);
  await page.getByRole('tab', { name: /Activos/ }).click();
  await expect(rowOf(page, `${person} Mora`)).toBeVisible();

  // Fits the screen: no sideways scroll on a phone or a laptop.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('a search with no match offers to add what was typed', async ({ page }, testInfo) => {
  const name = `Nuevo${testInfo.project.name.replace(/\W+/g, '')} Cardenas`;
  await signIn(page);
  await page.goto('/miembros');

  await page.getByLabel('Buscar miembro').fill(name);
  await page.getByRole('button', { name: `Agregar «${name}»` }).click();
  const dialog = page.getByRole('dialog', { name: 'Agregar miembro' });
  await expect(dialog.getByLabel('Nombre como va en el libro')).toHaveValue(name);
  await dialog.getByRole('button', { name: 'Agregar miembro' }).click();
  await expect(page.getByRole('status')).toHaveText(/Miembro agregado/);
  await expect(rowOf(page, name)).toBeVisible();
});

test('a repeated name is rejected, and a deactivated one is offered to be activated instead', async ({ page }, testInfo) => {
  const tag = testInfo.project.name.replace(/\W+/g, '');
  const name = `Duplicado${tag} Rios`;
  const other = `Otro${tag} Mora`;
  await signIn(page);
  await page.goto('/miembros');
  await addMember(page, name, 'Persona');
  await addMember(page, other, 'Familia');

  // Same name with other capitals, accents and spaces: rejected, nothing is created.
  await page.getByRole('button', { name: 'Agregar miembro' }).first().click();
  let dialog = page.getByRole('dialog', { name: 'Agregar miembro' });
  await dialog.getByLabel('Nombre como va en el libro').fill(`  ${name.toUpperCase().replace('RIOS', 'RÍOS')} `);
  await dialog.getByRole('button', { name: 'Agregar miembro' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Ya hay un miembro con ese nombre.');
  await expect(dialog.getByRole('button', { name: 'Volver a activarlo' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Cerrar sin guardar' }).click();
  await expect(rowOf(page, name)).toHaveCount(1);

  // Renaming one member to another's name is rejected too.
  await rowOf(page, other).getByRole('button', { name: 'Editar' }).click();
  dialog = page.getByRole('dialog', { name: 'Editar miembro' });
  await dialog.getByLabel('Nombre como va en el libro').fill(name);
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Ya hay un miembro con ese nombre.');
  await dialog.getByRole('button', { name: 'Cerrar sin guardar' }).click();

  // Deactivate it: now the screen offers to activate it instead of creating another.
  await rowOf(page, name).getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('button', { name: 'Desactivar miembro' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Desactivar' }).click();
  await expect(rowOf(page, name)).toHaveCount(0);

  await page.getByRole('button', { name: 'Agregar miembro' }).first().click();
  dialog = page.getByRole('dialog', { name: 'Agregar miembro' });
  await dialog.getByLabel('Nombre como va en el libro').fill(name);
  await dialog.getByRole('button', { name: 'Agregar miembro' }).click();
  await expect(dialog.getByRole('alert')).toContainText('desactivado');
  await expect(dialog.getByText('Desactivado · 0 diezmos')).toBeVisible();
  await dialog.getByRole('button', { name: 'Volver a activarlo' }).click();

  await expect(page.getByRole('status')).toHaveText(/Miembro activado de nuevo/);
  await expect(dialog).toHaveCount(0);
  await expect(rowOf(page, name)).toHaveCount(1);
  await page.getByRole('tab', { name: /Desactivados/ }).click();
  await expect(rowOf(page, name)).toHaveCount(0);
});

test('the screen says which rule a name breaks, at creation and at a rename (#114)', async ({ page }, testInfo) => {
  const tag = testInfo.project.name.replace(/\W+/g, '');
  const name = `Reglas${tag} Pardo`;
  await signIn(page);
  await page.goto('/miembros');
  await addMember(page, name, 'Persona');

  await page.getByRole('button', { name: 'Agregar miembro' }).first().click();
  let dialog = page.getByRole('dialog', { name: 'Agregar miembro' });
  await dialog.getByLabel('Nombre como va en el libro').fill(`${name} 2`);
  await dialog.getByRole('button', { name: 'Agregar miembro' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('El nombre no puede llevar números.');
  await dialog.getByRole('button', { name: 'Cerrar sin guardar' }).click();

  await rowOf(page, name).getByRole('button', { name: 'Editar' }).click();
  dialog = page.getByRole('dialog', { name: 'Editar miembro' });
  await dialog.getByLabel('Nombre como va en el libro').fill(`${name} @`);
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('El nombre solo puede llevar letras, espacios, guion y apóstrofo.');
  await dialog.getByRole('button', { name: 'Cerrar sin guardar' }).click();
  await expect(rowOf(page, name)).toHaveCount(1);
});

test('the list shows how many tithes each member has: a table on a laptop, rows on a phone', async ({ page }, testInfo) => {
  const tag = testInfo.project.name.replace(/\W+/g, '');
  const name = `Resumen${tag} Vega`;
  await signIn(page);
  await page.goto('/miembros');
  await addMember(page, name, 'Familia');

  if (testInfo.project.name === 'laptop') {
    for (const heading of ['Nombre', 'Tipo', 'Diezmos', 'Último diezmo', 'Estado', 'Acciones']) {
      await expect(page.getByRole('columnheader', { name: heading })).toBeVisible();
    }
    await expect(rowOf(page, name)).toContainText('Activo');
    await expect(page.getByText(/^\d+ miembros?$/)).toBeVisible();
  } else {
    await expect(rowOf(page, name)).toContainText('Familia · 0 diezmos');
  }
});

test('a name over 80 characters is refused whole, typed or pasted, never cut (#138)', async ({ page, context }, testInfo) => {
  const tag = testInfo.project.name.replace(/\W+/g, '');
  const name = `Largo${tag} Pardo`;
  const long = `${name} ${'a'.repeat(80 - name.length)}`; // 81 characters
  const refusal = 'El nombre puede tener hasta 80 caracteres.';
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await signIn(page);
  await page.goto('/miembros');
  await addMember(page, name, 'Persona');

  // Creating, typing it.
  await page.getByRole('button', { name: 'Agregar miembro' }).first().click();
  let dialog = page.getByRole('dialog', { name: 'Agregar miembro' });
  let field = dialog.getByLabel('Nombre como va en el libro');
  await field.pressSequentially(long);
  await expect(field).toHaveValue(long);
  await dialog.getByRole('button', { name: 'Agregar miembro' }).click();
  await expect(dialog.getByRole('alert')).toHaveText(refusal);
  await expect(field).toHaveValue(long);
  await page.screenshot({ path: testInfo.outputPath('miembros-agregar.png') });
  await dialog.getByRole('button', { name: 'Cerrar sin guardar' }).click();

  // Renaming, pasting it.
  await rowOf(page, name).getByRole('button', { name: 'Editar' }).click();
  dialog = page.getByRole('dialog', { name: 'Editar miembro' });
  field = dialog.getByLabel('Nombre como va en el libro');
  await page.evaluate((text) => navigator.clipboard.writeText(text), long);
  await field.fill('');
  await field.press('ControlOrMeta+v');
  await expect(field).toHaveValue(long);
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(dialog.getByRole('alert')).toHaveText(refusal);
  await page.screenshot({ path: testInfo.outputPath('miembros-renombrar.png') });
  await dialog.getByRole('button', { name: 'Cerrar sin guardar' }).click();

  // Nothing was saved, cut or whole.
  await expect(rowOf(page, `Largo${tag}`)).toHaveCount(1);
  await expect(rowOf(page, `Largo${tag}`)).not.toContainText('aaa');
});

test('after a refused save the chosen type stays checked, creating and editing (#141)', async ({ page }, testInfo) => {
  const tag = testInfo.project.name.replace(/\W+/g, '');
  const name = `Tipo${tag} Prueba`;
  const long = `${name} ${'a'.repeat(80 - name.length)}`; // 81 characters, refused by the server
  await signIn(page);
  await page.goto('/miembros');
  await addMember(page, name, 'Persona');

  for (const { open, title, save } of [
    { open: () => page.getByRole('button', { name: 'Agregar miembro' }).first().click(), title: 'Agregar miembro', save: 'Agregar miembro' },
    { open: () => rowOf(page, name).getByRole('button', { name: 'Editar' }).click(), title: 'Editar miembro', save: 'Guardar cambios' },
  ]) {
    await open();
    const dialog = page.getByRole('dialog', { name: title });
    await dialog.getByLabel('Nombre como va en el libro').fill(long);
    await dialog.getByRole('radio', { name: 'Familia' }).check({ force: true });
    await dialog.getByRole('button', { name: save }).click();
    await expect(dialog.getByRole('alert')).toHaveText('El nombre puede tener hasta 80 caracteres.');
    await expect(dialog.getByRole('button', { name: save })).toBeEnabled();
    await expect(dialog.getByRole('radio', { name: 'Familia' })).toBeChecked();
    await expect(dialog.getByRole('radio', { name: 'Persona' })).not.toBeChecked();
    await page.screenshot({ path: testInfo.outputPath(`tipo-${title.split(' ')[0].toLowerCase()}.png`) });
    await dialog.getByRole('button', { name: 'Cerrar sin guardar' }).click();
  }
});
