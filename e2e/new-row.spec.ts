import { expect, test, type Page } from '@playwright/test';
import { entryLine, openRecord, pickFund, save } from './ledger-page';
import { registerChurch, signInAndAccept } from './own-church';

test.use({ colorScheme: 'dark' });

const NEW_ROW = 'rgb(26, 42, 34)';
const PLAIN = 'rgba(0, 0, 0, 0)';

async function recordIncome(page: Page, concept: string) {
  const form = await openRecord(page, 'Ingreso');
  await form.getByLabel('Monto').pressSequentially('12000');
  await pickFund(form, 'Ofrenda');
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

  await page.reload();
  await expect(entryLine(page, 'Ofrenda segunda')).toHaveCSS('background-color', PLAIN);
});
