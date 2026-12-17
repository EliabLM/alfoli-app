import { expect, test, type Locator, type Page } from '@playwright/test';
import { addMember } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { entryLine, openRecord, pickAccount, pickFund, save } from './ledger-page';
import { attemptTag, registerChurch, signInAndAccept } from './own-church';

const totalsOf = (form: Locator) => form.getByRole('region', { name: 'Totales de diezmos' });

async function bothThemes(page: Page, path: (name: string) => string, name: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: path(`${name}-${colorScheme}.png`) });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

test('ofrenda con miembro: se anota desde el Libro, se ve su nombre y los diezmos no cambian', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Ofrenda miembro', 'Rosa Ofrenda', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await addMember(page, 'Marta Inventada');
  await page.goto('/libro');

  let form = await openRecord(page, 'Ingreso');
  await pickFund(form, 'Diezmo');
  await form.getByLabel('Miembro que diezma').fill('mart');
  await form.getByRole('option', { name: /Marta Inventada/ }).click();
  await form.getByLabel('Monto').pressSequentially('100000');
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(totalsOf(form).getByTestId('fortnight-tithes')).toHaveText('$100.000');

  await pickFund(form, 'Ofrenda');
  const giver = form.getByRole('combobox', { name: '¿De quién? (opcional)' });
  await expect(giver).toHaveValue('');
  await expect(form.getByRole('checkbox', { name: 'Anónimo' })).toHaveCount(0);
  await expect(totalsOf(form)).toHaveCount(0);
  await giver.fill('mart');
  await form.getByRole('option', { name: /Marta Inventada/ }).click();
  await form.getByLabel('Monto').pressSequentially('50000');
  await pickAccount(form, 'Nequi del tesorero');
  await expectNoSidewaysScroll(page);
  await bothThemes(page, (file) => testInfo.outputPath(file), 'ofrenda-con-miembro');
  await save(form, 'Ingreso');

  await expect(entryLine(page, 'Ofrenda').filter({ hasText: 'Marta Inventada' })).toContainText('$50.000');
  await expect(entryLine(page, 'Diezmo').filter({ hasText: 'Marta Inventada' })).toContainText('$100.000');

  form = await openRecord(page, 'Ingreso');
  await pickFund(form, 'Diezmo');
  await expect(totalsOf(form).getByTestId('fortnight-tithes')).toHaveText('$100.000');
  await expect(totalsOf(form).getByTestId('previous-tithes-balance')).toHaveText('$0');
  await form.getByRole('button', { name: 'Cerrar sin guardar' }).click();
  await expect(form).toHaveCount(0);

  await entryLine(page, 'Ofrenda').getByRole('link', { name: /^Editar / }).filter({ visible: true }).click();
  const edit = page.getByRole('form', { name: 'Editar movimiento' });
  await expect(edit.getByText('Marta Inventada')).toBeVisible();
  await edit.getByRole('button', { name: 'Cambiar miembro' }).click();
  await expect(edit.getByRole('combobox', { name: '¿De quién? (opcional)' })).toHaveValue('');
  await edit.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(entryLine(page, 'Ofrenda')).toContainText('$50.000');
  await expect(entryLine(page, 'Ofrenda')).not.toContainText('Marta Inventada');
});
