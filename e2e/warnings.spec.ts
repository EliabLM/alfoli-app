import { expect, test, type Page } from '@playwright/test';
import { TEST_CHURCH } from './fixtures';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(TEST_CHURCH.treasurer.email);
  await page.getByLabel('Clave').fill(TEST_CHURCH.treasurer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: TEST_CHURCH.name })).toBeVisible();
}

test('avisos: an expense that leaves a restricted fund below zero is saved with a warning and the fund shows in red', async ({
  page,
}, testInfo) => {
  // Both projects (laptop and celular) and a retry share one database: one name each.
  const tag = `${testInfo.project.name} ${testInfo.retry}`;
  const fund = `Fondo restringido ${tag}`;
  await signIn(page);
  await page.getByRole('link', { name: 'Fondos' }).click();
  await page.getByLabel('Nombre del fondo nuevo').fill(fund);
  await page.getByLabel('Restringido: avisar si su saldo queda en negativo').check();
  await page.getByRole('button', { name: 'Crear fondo' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: fund })).toBeVisible();

  await page.getByRole('link', { name: 'Libro' }).click();
  const incomeForm = page.getByRole('form', { name: 'Registrar un ingreso' });
  await incomeForm.getByLabel('Concepto').fill(`Ingreso restringido ${tag}`);
  await incomeForm.getByLabel('Monto').pressSequentially('100000');
  await incomeForm.getByRole('radio', { name: fund, exact: true }).check({ force: true });
  await incomeForm.getByLabel('Efectivo').check({ force: true });
  await incomeForm.getByRole('button', { name: 'Registrar ingreso' }).click();
  await expect(page.getByRole('row').filter({ hasText: `Ingreso restringido ${tag}` })).toBeVisible();

  const byFund = page.getByRole('region', { name: 'Saldo por fondo' });
  const line = byFund.getByRole('listitem').filter({ hasText: fund });
  await expect(line).not.toContainText('En negativo');

  const form = page.getByRole('form', { name: 'Registrar un gasto' });
  await form.getByLabel('Monto').pressSequentially('130000');
  await form.getByLabel('Concepto').fill(`Gasto sobre el fondo ${tag}`);
  await form.getByLabel('Fondo').selectOption({ label: fund });
  await form.getByLabel('Ministerio').selectOption({ label: 'Administración' });
  await form.getByLabel('Efectivo').check();
  await form.getByRole('button', { name: 'Registrar gasto' }).click();

  // The expense is saved anyway and the warning tells what happened.
  await expect(page.getByRole('row').filter({ hasText: `Gasto sobre el fondo ${tag}` })).toBeVisible();
  const notice = form.getByRole('status');
  await expect(notice).toContainText('Gasto registrado');
  await expect(notice).toContainText(`El fondo restringido «${fund}» queda en negativo: \u2212$30.000.`);

  // The fund shows in red, with words too, not only the color.
  await expect(line).toContainText('En negativo');
  await expect(line.getByText('\u2212$30.000')).toHaveClass(/text-destructive/);

  // The next expense starts clean: the old warning is gone once the treasurer types again.
  await form.getByLabel('Concepto').fill('Otro gasto');
  await expect(form.getByRole('status')).toHaveCount(0);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('avisos: Alabanzas paid from another fund, and the Diezmo de diezmos paying another ministry, warn without blocking', async ({
  page,
}, testInfo) => {
  const tag = `${testInfo.project.name} ${testInfo.retry}`;
  await signIn(page);
  await page.getByRole('link', { name: 'Ministerios' }).click();
  // The ministry is shared by both projects: only the first one creates it.
  if ((await page.getByRole('listitem').filter({ hasText: 'Alabanzas' }).count()) === 0) {
    await page.getByLabel('Nombre del ministerio nuevo').fill('Alabanzas');
    await page.getByRole('button', { name: 'Crear ministerio' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: 'Alabanzas' })).toBeVisible();
  }

  await page.getByRole('link', { name: 'Libro' }).click();
  const form = page.getByRole('form', { name: 'Registrar un gasto' });

  await form.getByLabel('Monto').pressSequentially('10000');
  await form.getByLabel('Concepto').fill(`Instrumentos ${tag}`);
  await form.getByLabel('Fondo').selectOption({ label: 'Ofrendas' });
  await form.getByLabel('Ministerio').selectOption({ label: 'Alabanzas' });
  await form.getByLabel('Efectivo').check();
  await form.getByRole('button', { name: 'Registrar gasto' }).click();
  await expect(page.getByRole('row').filter({ hasText: `Instrumentos ${tag}` })).toBeVisible();
  await expect(form.getByRole('status')).toContainText(
    'El ministerio «Alabanzas» se paga con el Diezmo de diezmos y este gasto sale de «Ofrendas».',
  );

  await form.getByLabel('Monto').pressSequentially('5000');
  await form.getByLabel('Concepto').fill(`Pago de otro ministerio ${tag}`);
  await form.getByLabel('Fondo').selectOption({ label: 'Diezmo de diezmos' });
  await form.getByLabel('Ministerio').selectOption({ label: 'Administración' });
  await form.getByLabel('Efectivo').check();
  await form.getByRole('button', { name: 'Registrar gasto' }).click();
  await expect(page.getByRole('row').filter({ hasText: `Pago de otro ministerio ${tag}` })).toBeVisible();
  await expect(form.getByRole('status')).toContainText(
    'El Diezmo de diezmos se usa para el ministerio «Alabanzas» y este gasto es de «Administración».',
  );
});
