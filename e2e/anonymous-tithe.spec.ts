import { expect, test, type Locator, type Page } from '@playwright/test';
import { addMember } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { entryLine, openRecord, pickFund } from './ledger-page';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

/** Spec 113, stories 27 to 32: a tithe whose giver is not identified. */

const box = (form: Locator) => form.getByRole('checkbox', { name: 'Anónimo' });

/** Light and dark, for the pull request. */
async function bothThemes(page: Page, path: (name: string) => string, name: string, fullPage = false) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: path(`${name}-${colorScheme}.png`), fullPage });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

test('sobre anónimo: counted from the keyboard, given its member and named in the book and the minutes', async ({
  page,
}, testInfo) => {
  test.slow();
  const shot = (file: string) => testInfo.outputPath(file);
  const church = registerChurch('Anonimo', 'Rosa Anonimo', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await addMember(page, 'Marta Inventada');
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const envelopes = page.getByRole('region', { name: 'Sobres' });
  const search = envelopes.getByLabel('Miembro que diezma');

  // The first option of the search is the anonymous tithe: Enter marks it and goes to the amount.
  await search.focus();
  await expect(envelopes.getByRole('option', { selected: true })).toHaveText('Diezmo anónimo· sin miembro');
  await bothThemes(page, shot, 'buscador');
  await page.keyboard.press('Enter');
  await expect(box(envelopes)).toBeChecked();
  await expect(envelopes.getByLabel('Monto')).toBeFocused();
  await page.keyboard.type('50000');
  await expectNoSidewaysScroll(page);
  await bothThemes(page, shot, 'anonimo-marcado');
  await page.keyboard.press('Enter');

  await expect(page.getByRole('status').filter({ hasText: 'Sobre guardado.' })).toBeVisible();
  await expect(envelopes.getByTestId('envelopes-total')).toHaveText('$50.000');
  // The next envelope starts on the empty search, unmarked.
  await expect(box(envelopes)).not.toBeChecked();
  await expect(search).toBeFocused();

  // With the box and a touch, a second one.
  await box(envelopes).check();
  await expect(envelopes.getByLabel('Monto')).toBeFocused();
  await envelopes.getByLabel('Monto').pressSequentially('30000');
  await envelopes.getByRole('button', { name: 'Guardar sobre' }).click();
  await expect(envelopes.getByTestId('envelopes-total')).toHaveText('$80.000');
  await expect(envelopes.getByRole('listitem').filter({ hasText: 'Diezmo anónimo' })).toHaveCount(2);

  // Later it is known who gave the second one.
  await envelopes.getByRole('listitem').filter({ hasText: '$30.000' }).getByRole('link', { name: 'Corregir el sobre anónimo' }).click();
  await expect(page.getByText('Corrigiendo un diezmo anónimo pendiente')).toBeVisible();
  await bothThemes(page, shot, 'corregir');
  const edit = page.getByRole('form', { name: 'Editar movimiento' });
  await box(edit).uncheck();
  await edit.getByLabel('Miembro que diezma').fill('marta');
  await edit.getByRole('option', { name: /Marta Inventada/ }).click();
  await edit.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(envelopes.getByRole('listitem').filter({ hasText: 'Marta Inventada' })).toContainText('$30.000');
  await expect(envelopes.getByTestId('envelopes-total')).toHaveText('$80.000');

  // By transfer, from the book.
  await page.goto('/libro');
  const form = await openRecord(page, 'Ingreso');
  await pickFund(form, 'Diezmo');
  await form.getByRole('radio', { name: /^Nequi del tesorero/ }).check({ force: true });
  await box(form).check();
  await expect(form.getByLabel('Concepto')).toHaveValue('Diezmo anónimo');
  await form.getByLabel('Monto').pressSequentially('20000');
  await bothThemes(page, shot, 'ingreso-anonimo');
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(form.getByRole('status')).toHaveText(/Ingreso guardado/);
  await form.getByRole('button', { name: 'Cerrar sin guardar' }).click();
  await expect(entryLine(page, 'Diezmo anónimo').filter({ hasText: 'Nequi del tesorero' })).toContainText('$20.000');
  await bothThemes(page, shot, 'libro', true);

  // The 10 % counts them, and the minutes list them last in the block of tithes.
  await goTo(page, 'Conciliar');
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  const titheLine = open.getByRole('group', { name: 'Diezmo de diezmos', exact: true });
  await expect(titheLine).toContainText('Propuesto: 10 % de los diezmos ($100.000), truncado a miles.');
  await expect(titheLine.getByLabel('Monto de Diezmo de diezmos en Efectivo')).toHaveValue('10.000');
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await page.getByRole('region', { name: 'Conciliaciones cerradas' }).getByRole('link', { name: /Ver acta/ }).click();
  // In the block of tithes, by member, and the anonymous ones last.
  const tithesBlock = page.getByRole('region', { name: 'Diezmos', exact: true });
  await expect(tithesBlock.getByText('Anónimo', { exact: true })).toHaveCount(2);
  await expect(tithesBlock.getByRole('listitem').filter({ hasText: 'Marta Inventada' })).toContainText('$30.000');
  await expect(tithesBlock.getByRole('listitem').last()).toContainText('Anónimo');
  await bothThemes(page, shot, 'acta', true);
});
