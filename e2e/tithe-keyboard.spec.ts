import { expect, test, type Locator, type Page } from '@playwright/test';
import { addMember } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { entryLine, isPhone, openRecord, pickFund } from './ledger-page';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

/** Spec 113, stories 1 to 8: one tithe after another without leaving the keyboard. */

/** From the empty search: type, mark with the arrows, Enter, the amount, Enter. */
async function typeTithe(page: Page, form: Locator, typed: string, downs: number, member: string, amount: string) {
  const search = form.getByLabel('Miembro que diezma');
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');
  await page.keyboard.type(typed);
  for (let step = 0; step < downs; step += 1) await page.keyboard.press('ArrowDown');
  await expect(form.getByRole('option', { selected: true })).toContainText(member);
  await page.keyboard.press('Enter');
  await expect(form.getByText(member).first()).toBeVisible();
  await expect(form.getByLabel('Monto')).toBeFocused();
  await page.keyboard.type(amount);
  await page.keyboard.press('Enter');
}

test('teclado en los sobres: three envelopes in a row without the mouse', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Teclado', 'Rosa Teclado', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await addMember(page, 'Familia Ríos Prueba');
  await addMember(page, 'Marta Inventada');
  await addMember(page, 'Mario Inventado');
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const envelopes = page.getByRole('region', { name: 'Sobres' });

  // The keys are explained where there is a keyboard.
  await expect(envelopes.getByText('en el monto guarda y vuelve al buscador')).toBeVisible({ visible: !isPhone(page) });

  await envelopes.getByLabel('Miembro que diezma').focus();
  for (const [typed, downs, member, amount, total] of [
    ['rios', 0, 'Familia Ríos Prueba', '120000', '$120.000'],
    // «Mario» comes before «Marta»: one arrow down reaches the second match.
    ['mar', 1, 'Marta Inventada', '50000', '$170.000'],
    ['mario', 0, 'Mario Inventado', '30000', '$200.000'],
  ] as const) {
    await typeTithe(page, envelopes, typed, downs, member, amount);
    await expect(page.getByRole('status').filter({ hasText: 'Sobre guardado.' })).toBeVisible();
    await expect(envelopes.getByRole('listitem').filter({ hasText: member })).toBeVisible();
    await expect(envelopes.getByTestId('envelopes-total')).toHaveText(total);
    await expect(envelopes.getByLabel('Monto')).toHaveValue('');
  }
  await expect(envelopes.getByLabel('Miembro que diezma')).toBeFocused();
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('sobres-teclado.png') });
});

test('teclado en Nuevo ingreso: the panel stays open for the next tithe, and Escape only closes the list', async ({
  page,
}, testInfo) => {
  test.slow();
  const church = registerChurch('TecladoLibro', 'Rosa Libro', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await addMember(page, 'Familia Ríos Prueba');
  await addMember(page, 'Marta Inventada');
  await page.goto('/libro');
  const form = await openRecord(page, 'Ingreso');
  await pickFund(form, 'Diezmos');
  await form.getByRole('radio', { name: /^Nequi del tesorero/ }).check({ force: true });
  const search = form.getByLabel('Miembro que diezma');
  await search.focus();

  await typeTithe(page, form, 'rios', 0, 'Familia Ríos Prueba', '210000');
  await expect(form.getByRole('status')).toHaveText('Ingreso guardado.');
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');
  await expect(form.getByLabel('Monto')).toHaveValue('');
  // What is the same for the next envelope stays.
  await expect(form.getByRole('radio', { name: 'Diezmos', exact: true })).toBeChecked();
  await expect(form.getByRole('radio', { name: /^Nequi del tesorero/ })).toBeChecked();
  await expect(form.getByLabel('Concepto')).toHaveValue('Diezmo');
  await page.screenshot({ path: testInfo.outputPath('ingreso-guardado.png') });

  await typeTithe(page, form, 'marta', 0, 'Marta Inventada', '40000');
  await expect(search).toBeFocused();
  await expect(form.getByLabel('Monto')).toHaveValue('');

  await page.keyboard.type('mar');
  await page.screenshot({ path: testInfo.outputPath('ingreso-buscando.png') });
  await page.keyboard.press('Escape');
  await expect(form.getByRole('option')).toHaveCount(0);
  await expect(search).toHaveValue('mar');
  await expect(form).toBeVisible();
  // With the list closed, Escape closes the panel as before.
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);

  await expect(entryLine(page, 'Familia Ríos Prueba')).toContainText('$210.000');
  await expect(entryLine(page, 'Marta Inventada')).toContainText('$40.000');
  await expect(entryLine(page, 'Marta Inventada')).toContainText('Nequi del tesorero');
});
