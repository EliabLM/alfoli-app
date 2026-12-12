import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';
import { goTo } from './navigation';
import { entryLine, openRecord, pickAccount, pickFund, save } from './ledger-page';
import { registerChurch, signInAndAccept } from './own-church';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

async function slowNavigations(page: Page, ms: number) {
  await page.route(
    (url) => url.searchParams.has('_rsc'),
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      await route.continue();
    },
  );
}

const skeleton = (page: Page) => page.getByLabel('Cargando el libro');

async function holdNavigations(page: Page) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    (url) => url.searchParams.has('_rsc'),
    async (route) => {
      if (!route.request().headers()['next-router-prefetch']) await released;
      await route.continue();
    },
  );
  return release;
}

async function expectSkeleton(page: Page) {
  await expect(skeleton(page)).toBeVisible();
  await expect(skeleton(page).getByRole('heading', { name: 'Libro', exact: true })).toBeVisible();
}

test('esqueleto de carga del libro: entering the book shows its shape while it loads, and the book follows', async ({ page }) => {
  const prefetched = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/libro' && !!response.request().headers()['next-router-prefetch'],
  );
  await signIn(page);
  await (await prefetched).finished();
  const release = await holdNavigations(page);

  await goTo(page, 'Libro');
  await expectSkeleton(page);
  release();

  await expect(page.getByRole('button', { name: /^Registrar/ }).first()).toBeVisible();
  await expect(skeleton(page)).toHaveCount(0);
});

test('esqueleto de carga desde «Registrar diezmo»: the book shows its shape and then opens the form', async ({ page }) => {
  await signIn(page);
  await page.reload({ waitUntil: 'networkidle' });
  const release = await holdNavigations(page);

  await page.getByRole('link', { name: 'Registrar diezmo' }).click();
  await expectSkeleton(page);
  release();

  await expect(page.getByRole('dialog').getByRole('button', { name: 'Guardar ingreso' })).toBeVisible();
  await expect(page).toHaveURL(/\/libro$/);
});

test('esqueleto de carga desde «Trasladar entre cuentas»: the book shows its shape and then opens the transfer', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Trasladar', 'Rosa Trasladar', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await page.goto('/libro');
  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('100000');
  await pickFund(income, 'Ofrenda');
  await pickAccount(income, 'Nequi del tesorero');
  await save(income, 'Ingreso');

  await page.goto('/cuentas', { waitUntil: 'networkidle' });
  const account = page.getByRole('listitem', { name: 'Nequi del tesorero', exact: true });
  await account.getByRole('button', { name: 'Desactivar' }).click();
  const link = account.getByRole('alert').getByRole('link', { name: 'Trasladar entre cuentas' });
  await expect(link).toBeVisible();
  await link.scrollIntoViewIfNeeded();
  await page.waitForLoadState('networkidle');
  const release = await holdNavigations(page);

  await link.click();
  await expectSkeleton(page);
  release();

  const transfer = page.getByRole('dialog', { name: 'Trasladar entre cuentas' });
  await expect(transfer.getByRole('radiogroup', { name: 'Cuenta de origen' }).getByRole('radio', { name: /^Nequi del tesorero/ })).toBeChecked();
  await expect(page).toHaveURL(/\/libro$/);
});

test('guardar no cuelga el libro: an income, an expense and an edit refresh the book without getting stuck', async ({ page }, testInfo) => {
  const tag = `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`;
  await signIn(page);
  await slowNavigations(page, 400);

  await goTo(page, 'Libro');
  await expect(page.getByRole('heading', { name: 'Libro', exact: true })).toBeVisible();
  await expect(skeleton(page)).toHaveCount(0);

  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('300000');
  await pickFund(income, 'Ofrenda');
  await income.getByLabel('Concepto').fill(`Ingreso ${tag}`);
  await save(income, 'Ingreso');
  await expect(entryLine(page, `Ingreso ${tag}`)).toContainText('$300.000');

  const expense = await openRecord(page, 'Gasto');
  await expense.getByLabel('Monto').pressSequentially('50000');
  await expense.getByLabel('Ministerio').selectOption({ label: 'Administración' });
  await expense.getByLabel('Concepto').fill(`Gasto ${tag}`);
  await save(expense, 'Gasto');
  await expect(entryLine(page, `Gasto ${tag}`)).toContainText('$50.000');

  await entryLine(page, `Ingreso ${tag}`).getByRole('link', { name: 'Editar' }).click();
  await page.waitForTimeout(300);
  await expect(skeleton(page)).toHaveCount(0);
  const edit = page.getByRole('form', { name: 'Editar movimiento' });
  await edit.getByLabel('Monto').fill('');
  await edit.getByLabel('Monto').pressSequentially('400000');
  await edit.getByRole('button', { name: 'Guardar cambios' }).click();

  await expect(page.getByRole('heading', { name: 'Libro', exact: true })).toBeVisible();
  await expect(entryLine(page, `Ingreso ${tag}`)).toContainText('$400.000');
});
