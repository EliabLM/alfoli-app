import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectNoSidewaysScroll } from './layout';
import { openRecord, pickAccount, pickFund, save } from './ledger-page';
import { createPayment } from './line-items-page';
import { goTo } from './navigation';
import { addPastorNequi, enterAsNewPastor, registerChurch, signInAndAccept } from './own-church';

/**
 * Issue 244: in the table of the Reparto (2xl and wider) the name of the line
 * item, its type label and «Fondo nuevo» stay inside their column and never
 * reach the Concepto. Narrower, each line is a card and they stay inside it.
 * Long names of several words and of one long word. Invented figures.
 */

const MANY_WORDS = 'Mantenimiento general del templo y los salones';
const ONE_WORD = 'Electrodomesticosdelcomedorparroquial';
const FUND = 'Ayuda social para las familias de la congregación';

const distribution = (page: Page) => page.getByRole('region', { name: 'Reparto', exact: true });

/** Where the first cell of every line ends, and what in it goes past: nothing may. */
async function cellsOf(lines: Locator) {
  return lines.evaluateAll((items) =>
    items.map((item) => {
      const li = item as HTMLElement;
      const cell = li.firstElementChild as HTMLElement;
      const style = getComputedStyle(li);
      const tracks = style.gridTemplateColumns.split(' ').map(parseFloat);
      const table = style.display === 'grid';
      const box = li.getBoundingClientRect();
      // The right edge the first cell may reach: the left of the Concepto in a table, the edge of the card otherwise.
      const limit = table
        ? box.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth) + tracks[0]!
        : box.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth);
      const rights: number[] = [];
      // Every box and every line of text of the cell.
      for (const element of [cell, ...cell.querySelectorAll<HTMLElement>('*')]) {
        if (element !== cell) rights.push(element.getBoundingClientRect().right);
        for (const child of element.childNodes) {
          if (child.nodeType !== Node.TEXT_NODE || !child.textContent?.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(child);
          for (const rect of range.getClientRects()) rights.push(rect.right);
        }
      }
      const trash = li.querySelector<HTMLElement>('button[aria-label^="Quitar la línea"]');
      return {
        name: li.getAttribute('aria-label') ?? '',
        table,
        past: Math.max(...rights) - limit,
        cellPast: cell.scrollWidth - cell.clientWidth,
        trashLeft: trash && !table ? trash.getBoundingClientRect().left : null,
        farthest: Math.max(...rights),
      };
    }),
  );
}

async function expectTheNamesToFit(page: Page, lines: Locator, table: boolean) {
  const cells = await cellsOf(lines);
  expect(cells.length).toBeGreaterThanOrEqual(5);
  for (const cell of cells) {
    expect(cell.table, `${cell.name}: table or card`).toBe(table);
    expect(cell.past, `${cell.name}: pixels of its name or label past its column`).toBeLessThanOrEqual(0);
    expect(cell.cellPast, `${cell.name}: its column scrolls`).toBeLessThanOrEqual(0);
    // On a card the button that removes the line is at the corner: the name stays left of it.
    if (cell.trashLeft !== null) expect(cell.farthest, `${cell.name}: over the button that removes it`).toBeLessThanOrEqual(cell.trashLeft);
  }
  await expectNoSidewaysScroll(page);
}

test('reparto: the name and the labels of a line stay in their column on every width, for the treasurer and the pastor', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'laptop', 'the widths are set here');
  test.setTimeout(240_000);
  const church = registerChurch('Columna', 'Rosa Columna', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await addPastorNequi(church.email);
  await signInAndAccept(page, church);
  await page.setViewportSize({ width: 1536, height: 1000 });

  await page.goto('/libro');
  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('3000000');
  await pickFund(income, 'Ofrenda');
  await pickAccount(income, 'Efectivo');
  await save(income, 'Ingreso');

  // Two line items with a long name, in the catalog.
  await goTo(page, 'Rubros');
  await createPayment(page, MANY_WORDS);
  await createPayment(page, ONE_WORD);

  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  // The first distribution brings every active line item, the two new ones too.
  // A fund created from here: a long name, a transfer label of its own and «Fondo nuevo».
  await distribution(page).getByRole('button', { name: 'Crear fondo' }).click();
  const dialog = page.getByRole('dialog', { name: 'Crear fondo' });
  await dialog.getByLabel('Nombre').fill(FUND);
  await dialog.getByRole('button', { name: 'Crear fondo' }).click();
  await expect(dialog).toHaveCount(0);
  const fundLine = distribution(page).getByRole('group', { name: FUND, exact: true });
  await expect(fundLine).toContainText('Fondo nuevo');

  // A divided line: its accounts column grows.
  const payroll = distribution(page).getByRole('group', { name: /^Nómina/ });
  await payroll.getByLabel('Monto de Nómina en Efectivo').pressSequentially('900000');
  await payroll.getByRole('button', { name: 'Dividir' }).click();
  await payroll.getByLabel('Cuenta de Nómina, parte 2').selectOption({ label: 'Nequi del pastor' });
  await expect(distribution(page).getByRole('status').filter({ hasText: 'Guardado' })).toBeVisible();

  const lines = distribution(page).getByRole('list', { name: 'Líneas del reparto' }).getByRole('group');
  await expect(lines).toHaveCount(5);
  for (const width of [1536, 1920, 2560]) {
    await page.setViewportSize({ width, height: 1000 });
    await expectTheNamesToFit(page, lines, true);
    if (width === 1536) await page.screenshot({ path: testInfo.outputPath('reparto-columna-1536.png'), fullPage: true });
  }
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await expectTheNamesToFit(page, lines, false);
    await page.screenshot({ path: testInfo.outputPath(`reparto-columna-${width}.png`), fullPage: true });
  }

  // The pastor reads the same lines, with no form.
  await page.setViewportSize({ width: 1536, height: 1000 });
  await enterAsNewPastor(page, church);
  await goTo(page, 'Actas');
  await expect(distribution(page)).toContainText('Usted ve el reparto en modo de solo lectura.');
  await expect(lines).toHaveCount(5);
  for (const width of [1536, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await expectTheNamesToFit(page, lines, true);
  }
  await page.screenshot({ path: testInfo.outputPath('reparto-columna-pastor.png'), fullPage: true });
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await expectTheNamesToFit(page, lines, false);
  }
});
