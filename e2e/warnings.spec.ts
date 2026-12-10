import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { goTo } from './navigation';
import { entryLine, fundBalances, openRecord, pickFund, save } from './ledger-page';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

async function createRestrictedFund(page: Page, fund: string) {
  await goTo(page, 'Fondos');
  await page.getByLabel('Nombre del fondo nuevo').fill(fund);
  await page.getByLabel('Restringido: avisar si su saldo queda en negativo').check();
  await page.getByRole('button', { name: 'Crear fondo' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: fund })).toBeVisible();
}

async function recordIncome(page: Page, fund: string, concept: string, amount: string) {
  const form = await openRecord(page, 'Ingreso');
  await form.getByLabel('Monto').pressSequentially(amount);
  await pickFund(form, fund);
  await form.getByLabel('Concepto').fill(concept);
  await save(form, 'Ingreso');
  await expect(entryLine(page, concept)).toBeVisible();
}

async function recordExpense(page: Page, expense: { fund: string; ministry: string; concept: string; amount: string }) {
  const form = await openRecord(page, 'Gasto');
  await form.getByLabel('Monto').pressSequentially(expense.amount);
  await pickFund(form, expense.fund);
  await form.getByLabel('Ministerio').selectOption({ label: expense.ministry });
  await form.getByLabel('Concepto').fill(expense.concept);
  await save(form, 'Gasto');
  await expect(entryLine(page, expense.concept)).toBeVisible();
}

test('avisos: an expense that leaves a restricted fund below zero is saved with a warning and the fund shows in red', async ({
  page,
}, testInfo) => {
  // Both projects (laptop and celular) and a retry share one database: one name each.
  const tag = `${testInfo.project.name} ${testInfo.retry}`;
  const fund = `Fondo restringido ${tag}`;
  await signIn(page);
  await createRestrictedFund(page, fund);

  await goTo(page, 'Libro');
  await recordIncome(page, fund, `Ingreso restringido ${tag}`, '100000');
  const line = (await fundBalances(page)).getByRole('listitem').filter({ hasText: fund });
  await expect(line).not.toContainText('En negativo');

  await recordExpense(page, { fund, ministry: 'Administración', concept: `Gasto sobre el fondo ${tag}`, amount: '130000' });

  // The expense is saved anyway and the warning tells what happened.
  const notice = page.getByRole('status');
  await expect(notice).toContainText('Gasto guardado, con avisos.');
  await expect(notice).toContainText(`El fondo restringido «${fund}» queda en negativo: \u2212$30.000.`);

  // The fund shows in red, with words too, not only the color.
  await fundBalances(page);
  await expect(line).toContainText('En negativo');
  await expect(line.getByText('\u2212$30.000')).toHaveClass(/text-destructive/);

  // The next expense starts clean: the old warning is gone once the treasurer opens the form again.
  await openRecord(page, 'Gasto');
  await expect(page.getByText('Gasto guardado, con avisos.')).toHaveCount(0);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('avisos al editar: correcting an expense so a restricted fund goes below zero shows the warning before going back to the book', async ({
  page,
}, testInfo) => {
  const tag = `${testInfo.project.name} ${testInfo.retry}`;
  const fund = `Restringido editado ${tag}`;
  const concept = `Gasto a corregir ${tag}`;
  await signIn(page);
  await createRestrictedFund(page, fund);

  await page.goto('/libro');
  await recordIncome(page, fund, `Ingreso para corregir ${tag}`, '100000');
  await recordExpense(page, { fund, ministry: 'Administración', concept, amount: '40000' });
  await expect(page.getByRole('status')).toContainText('Gasto guardado.');
  await expect(page.getByRole('status')).not.toContainText('con avisos');

  await entryLine(page, concept).getByRole('link', { name: 'Editar' }).click();
  const edit = page.getByRole('form', { name: 'Editar movimiento' });
  await edit.getByLabel('Monto').fill('');
  await edit.getByLabel('Monto').pressSequentially('150000');
  await edit.getByRole('button', { name: 'Guardar cambios' }).click();

  // Saved anyway: the warning stays on screen until the treasurer goes back.
  const notice = page.getByRole('status');
  await expect(notice).toContainText('Cambios guardados, con avisos.');
  await expect(notice).toContainText(`El fondo restringido «${fund}» queda en negativo: \u2212$50.000.`);
  await page.getByRole('link', { name: 'Volver al libro' }).click();

  await expect(page.getByRole('heading', { name: 'Libro', exact: true })).toBeVisible();
  await expect(entryLine(page, concept)).toContainText('$150.000');
  const line = (await fundBalances(page)).getByRole('listitem').filter({ hasText: fund });
  await expect(line).toContainText('En negativo');
});

test('avisos: the ministry of an expense gives none, whatever fund pays it', async ({ page }, testInfo) => {
  const tag = `${testInfo.project.name} ${testInfo.retry}`;
  await signIn(page);
  await goTo(page, 'Ministerios');
  // The ministry is shared by both projects: only the first one creates it.
  // `count` does not wait: the list is there once the form to add one is.
  await expect(page.getByLabel('Nombre del ministerio nuevo')).toBeVisible();
  if ((await page.getByRole('listitem').filter({ hasText: 'Alabanzas' }).count()) === 0) {
    await page.getByLabel('Nombre del ministerio nuevo').fill('Alabanzas');
    await page.getByRole('button', { name: 'Crear ministerio' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: 'Alabanzas' })).toBeVisible();
  }

  await goTo(page, 'Libro');
  // The account may go below zero, which has its own warning: only the ministry is checked here.
  const notice = page.getByRole('status');
  await recordExpense(page, { fund: 'Ofrendas', ministry: 'Alabanzas', concept: `Concierto ${tag}`, amount: '10000' });
  await expect(notice).toContainText('Gasto guardado');
  await expect(notice).not.toContainText('Diezmo de diezmos');

  await recordExpense(page, { fund: 'Diezmo de diezmos', ministry: 'Administración', concept: `Pago de otro ministerio ${tag}`, amount: '5000' });
  await expect(notice).toContainText('Gasto guardado');
  await expect(notice).not.toContainText('Diezmo de diezmos');
});
