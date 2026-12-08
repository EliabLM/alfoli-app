import { expect, test, type Page } from '@playwright/test';
import { entryLine, openRecord, pickFund, save } from './ledger-page';
import { registerChurch, signInAndAccept } from './own-church';

/**
 * The row just saved stands out in the book (ALF-37, Design «pantallas en
 * oscuro»: --new-row), as a row of the table and as an item of the phone list.
 */
test.use({ colorScheme: 'dark' });

/** --new-row of the dark theme, and no background of its own. */
const NEW_ROW = 'rgb(26, 42, 34)';
const PLAIN = 'rgba(0, 0, 0, 0)';

async function recordIncome(page: Page, concept: string) {
  const form = await openRecord(page, 'Ingreso');
  await form.getByLabel('Monto').pressSequentially('12000');
  await pickFund(form, 'Ofrendas');
  await form.getByLabel('Concepto').fill(concept);
  await save(form, 'Ingreso');
  await expect(entryLine(page, concept)).toBeVisible();
}

test('the entry just saved is highlighted, and the next one takes its place', async ({ page }, testInfo) => {
  const church = registerChurch('Fila Nueva', 'Rosa Prueba', `${testInfo.project.name} ${testInfo.retry}`);
  await signInAndAccept(page, church);
  await page.goto('/libro');

  await recordIncome(page, 'Ofrenda primera');
  await expect(entryLine(page, 'Ofrenda primera')).toHaveCSS('background-color', NEW_ROW);

  await recordIncome(page, 'Ofrenda segunda');
  await expect(entryLine(page, 'Ofrenda segunda')).toHaveCSS('background-color', NEW_ROW);
  await expect(entryLine(page, 'Ofrenda primera')).toHaveCSS('background-color', PLAIN);

  // It is only what was just saved: loading the book again leaves every row plain.
  await page.reload();
  await expect(entryLine(page, 'Ofrenda segunda')).toHaveCSS('background-color', PLAIN);
});
