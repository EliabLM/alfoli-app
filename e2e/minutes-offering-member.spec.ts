import { expect, test, type Page } from '@playwright/test';
import { addMember, showPart } from './count-page';
import { recordInTheBook } from './ledger-page';
import { goTo } from './navigation';
import { openWithProposal } from './open-reconciliation';
import { attemptTag, registerChurch, signInAndAccept } from './own-church';

async function expectSummary(page: Page, lines: [string, string][]) {
  const summary = page.getByRole('region', { name: 'Resumen de la quincena' });
  for (const [term, amount] of lines) {
    await expect(summary.getByRole('term').filter({ hasText: new RegExp(`^${term}$`) }).locator('xpath=following-sibling::dd[1]')).toHaveText(amount);
  }
}

test('acta con una ofrenda con miembro: se ve el nombre en pantalla y en la impresión, y las cifras son las mismas', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Acta ofrenda miembro', 'Rosa Acta', attemptTag(testInfo));
  await signInAndAccept(page, church);
  await addMember(page, 'Marta Inventada');
  await recordInTheBook(
    page,
    { kind: 'Diezmo', amount: '200000', member: 'Marta Inventada' },
    { kind: 'Ofrenda', amount: '50000', member: 'Marta Inventada', concept: 'Ofrenda con nombre' },
    { kind: 'Ofrenda', amount: '30000', concept: 'Ofrenda del culto' },
  );

  await goTo(page, 'Conciliar');
  await openWithProposal(page);
  await expect(page.getByLabel('Monto de Diezmo de diezmos en Efectivo')).toHaveValue('20.000');
  await showPart(page, 'Plata real');
  const cash = page.getByRole('region', { name: 'Plata real' }).getByRole('group', { name: 'Efectivo' });
  await cash.getByLabel('Efectivo que tienen los pastores').pressSequentially('280000');
  await cash.getByRole('button', { name: 'Guardar' }).click();
  await expect(cash.getByTestId('difference')).toHaveText('Cuadra');
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(open).toHaveCount(0);
  await page.getByRole('region', { name: 'Conciliaciones cerradas' }).getByRole('link', { name: /Ver acta/ }).first().click();

  await expectSummary(page, [
    ['Diezmos', '$200.000'],
    ['Ofrendas', '$80.000'],
    ['Total quincena', '$280.000'],
    ['Saldo anterior', '$0'],
    ['Total', '$280.000'],
    ['Repartido', '−$20.000'],
    ['Queda', '$260.000'],
  ]);
  const block = (name: string) => page.getByRole('region', { name, exact: true });
  await expect(block('Ofrendas').getByTestId('block-head')).toContainText('2 ofrendas');
  await expect(block('Ofrendas').getByTestId('block-head')).toContainText('$80.000');
  const named = block('Ofrendas').getByRole('listitem').filter({ hasText: 'Ofrenda con nombre' });
  await expect(named).toContainText('Marta Inventada');
  await expect(named).toContainText('$50.000');
  const plain = block('Ofrendas').getByRole('listitem').filter({ hasText: 'Ofrenda del culto' });
  await expect(plain).toContainText('$30.000');
  await expect(plain).not.toContainText('Marta Inventada');
  await expect(block('Diezmos').getByRole('listitem')).toHaveCount(1);
  await expect(block('Diezmos').getByTestId('block-head')).toContainText('$200.000');
  await expect(block('Reparto').getByRole('group', { name: 'Lo que queda' })).toContainText('Disponible$280.000Total repartido$20.000Queda$260.000');

  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printed = 'yes';
    };
  });
  await page.getByRole('button', { name: 'Imprimir / guardar PDF' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes');
  const sheet = page.getByRole('article', { name: 'Hoja de impresión' });
  await page.emulateMedia({ media: 'print' });
  await expect(sheet).toBeVisible();
  const printed = sheet.getByRole('region', { name: 'Ofrendas', exact: true });
  await expect(printed.getByRole('row').filter({ hasText: 'Ofrenda con nombre' })).toContainText('Marta Inventada');
  await expect(printed.getByRole('row').filter({ hasText: 'Ofrenda del culto' })).not.toContainText('Marta Inventada');
  await expect(printed.getByRole('row').filter({ hasText: 'Ofrenda con nombre' })).toContainText('$50.000');
  await expect(sheet.getByRole('region', { name: 'Resumen de la quincena' })).toContainText('$260.000');
  await page.emulateMedia({ media: null });
});
