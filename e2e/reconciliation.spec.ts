import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { fortnightName, fortnightOf } from '../src/domain/reconciliation';
import { localDate } from '../src/domain/time';
import { TEST_CHURCH } from './fixtures';

/**
 * Closing takes every pending entry of the church, so each project (laptop,
 * celular) and each retry registers a church of its own with the onboarding
 * script: the other specs keep their pending entries.
 */
function registerChurch(tag: string) {
  const { password } = TEST_CHURCH.treasurer;
  const church = {
    name: `Iglesia Conciliación ${tag}`,
    email: `tesorero-conciliacion-${tag.replace(/\W+/g, '-')}@ejemplo.test`,
    password,
    treasurer: 'Rosa Conciliación',
  };
  execFileSync(
    'pnpm',
    ['-s', 'church:create', '--iglesia', church.name, '--nombre', church.treasurer, '--correo', church.email],
    { env: { ...process.env, TREASURER_PASSWORD: password }, stdio: 'inherit' },
  );
  return church;
}

async function signInAndAccept(page: Page, church: ReturnType<typeof registerChurch>) {
  await page.goto('/login');
  await page.getByLabel('Correo').fill(church.email);
  await page.getByLabel('Clave').fill(church.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/privacidad$/);
  await page.getByLabel(/la iglesia es la responsable/i).check();
  await page.getByRole('button', { name: 'Aceptar y continuar' }).click();
  await expect(page.getByRole('heading', { name: church.name })).toBeVisible();
}

test('cerrar una conciliación: the treasurer opens it, marks who was present and closes it; its entries are no longer edited', async ({
  page,
}, testInfo) => {
  const church = registerChurch(`${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  const concept = 'Ofrenda del culto del jueves';
  await signInAndAccept(page, church);

  // A pending entry with a date after the fortnight: the meeting takes it all the same (ADR 0002).
  await page.goto('/libro');
  const form = page.getByRole('form', { name: 'Registrar un ingreso' });
  await form.getByLabel('Concepto').fill(concept);
  await form.getByLabel('Monto').pressSequentially('250000');
  await form.getByRole('radio', { name: 'Ofrendas', exact: true }).check({ force: true });
  await form.getByLabel('Efectivo').check({ force: true });
  await form.getByRole('button', { name: 'Registrar ingreso' }).click();
  const row = page.getByRole('row').filter({ hasText: concept });
  await expect(row).toContainText('Pendiente');
  await expect(row.getByRole('link', { name: 'Editar' })).toBeVisible();

  // Open: named after the last 15th or end of month passed today.
  await page.getByRole('link', { name: 'Conciliar' }).first().click();
  await expect(page.getByRole('heading', { name: 'Conciliación', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const fortnight = fortnightName(fortnightOf(localDate(new Date())));
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await expect(open.getByRole('heading', { name: new RegExp(fortnight, 'i') })).toBeVisible();
  await expect(open.getByRole('row').filter({ hasText: concept })).toContainText('$ 250.000');
  await expect(page.getByRole('button', { name: 'Abrir conciliación' })).toHaveCount(0);

  // Without anyone present it does not close.
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  let dialog = page.getByRole('alertdialog', { name: 'Cerrar conciliación' });
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Falta marcar quiénes estuvieron presentes');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();

  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  dialog = page.getByRole('alertdialog', { name: 'Cerrar conciliación' });
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();

  // The closed one is listed with its minutes; a new one can be opened.
  await expect(page.getByRole('region', { name: /conciliación abierta/i })).toHaveCount(0);
  const closed = page.getByRole('region', { name: 'Conciliaciones cerradas' });
  const minutes = closed.getByRole('listitem').first();
  await expect(minutes).toContainText(new RegExp(fortnight, 'i'));
  await expect(minutes).toContainText(church.treasurer);
  await expect(minutes).toContainText('1 movimiento');
  await expect(page.getByRole('button', { name: 'Abrir conciliación' })).toBeVisible();

  // Fits the screen: no sideways scroll on a phone or a laptop.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  // In the book it is reconciled and cannot be edited any more.
  await page.goto('/libro');
  const reconciled = page.getByRole('row').filter({ hasText: concept });
  await expect(reconciled).toContainText('Conciliado');
  await expect(reconciled.getByRole('link', { name: 'Editar' })).toHaveCount(0);
});
