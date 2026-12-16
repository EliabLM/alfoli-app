import { expect, test, type Locator, type Page } from '@playwright/test';
import { addMember } from './count-page';
import { entryLine, openRecord, pickFund } from './ledger-page';
import { registerChurch, signInAndAccept } from './own-church';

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

test('teclado en Nuevo ingreso: the panel stays open for the next tithe, and Escape only closes the list', async ({
  page,
}, testInfo) => {
  test.slow();
  const church = registerChurch('TecladoLibro', 'Rosa Libro', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await addMember(page, 'Familia Ríos Prueba');
  await addMember(page, 'Marta Inventada');
  await addMember(page, 'Mario Inventado');
  await page.goto('/libro');
  const form = await openRecord(page, 'Ingreso');
  await pickFund(form, 'Diezmo');
  await form.getByRole('radio', { name: /^Nequi del tesorero/ }).check({ force: true });
  const search = form.getByLabel('Miembro que diezma');
  await search.focus();

  await typeTithe(page, form, 'rios', 0, 'Familia Ríos Prueba', '210000');
  await expect(form.getByRole('status')).toHaveText('Ingreso guardado.');
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');
  await expect(form.getByLabel('Monto')).toHaveValue('');
  await expect(form.getByRole('radio', { name: 'Diezmo', exact: true })).toBeChecked();
  await expect(form.getByRole('radio', { name: /^Nequi del tesorero/ })).toBeChecked();
  await expect(form.getByLabel('Concepto')).toHaveValue('Diezmo');
  await page.screenshot({ path: testInfo.outputPath('ingreso-guardado.png') });

  await typeTithe(page, form, 'mar', 1, 'Marta Inventada', '40000');
  await expect(search).toBeFocused();
  await expect(form.getByLabel('Monto')).toHaveValue('');

  await page.keyboard.type('mar');
  await page.screenshot({ path: testInfo.outputPath('ingreso-buscando.png') });
  await page.keyboard.press('Escape');
  await expect(form.getByRole('option')).toHaveCount(0);
  await expect(search).toHaveValue('mar');
  await expect(form).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);

  await expect(entryLine(page, 'Familia Ríos Prueba')).toContainText('$210.000');
  await expect(entryLine(page, 'Marta Inventada')).toContainText('$40.000');
  await expect(entryLine(page, 'Marta Inventada')).toContainText('Nequi del tesorero');
});
