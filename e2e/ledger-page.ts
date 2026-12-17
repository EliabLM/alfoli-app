import { expect, type Locator, type Page } from '@playwright/test';

export function isPhone(page: Page): boolean {
  return (page.viewportSize()?.width ?? 1280) < 768;
}

export async function openRecord(page: Page, kind: 'Ingreso' | 'Gasto'): Promise<Locator> {
  await expect(page.getByRole('heading', { name: 'Libro', exact: true })).toBeVisible();
  if (isPhone(page)) {
    const button = page.getByRole('button', { name: 'Registrar', exact: true });
    const first = page.getByRole('button', { name: 'Registrar un movimiento' });
    await button.or(first).click();
    const dialog = page.getByRole('dialog', { name: 'Registrar movimiento' });
    await dialog.getByRole('tab', { name: kind }).click();
    return ready(dialog, kind);
  }
  await page.getByRole('button', { name: `Registrar ${kind.toLowerCase()}` }).click();
  return ready(page.getByRole('dialog', { name: `Registrar ${kind.toLowerCase()}` }), kind);
}

async function ready(dialog: Locator, kind: 'Ingreso' | 'Gasto'): Promise<Locator> {
  await expect(dialog.getByRole('button', { name: `Guardar ${kind.toLowerCase()}` })).toBeVisible();
  return dialog;
}

export async function pickFund(form: Locator, name: string) {
  await form.getByRole('radio', { name, exact: true }).check({ force: true });
}

export async function save(form: Locator, kind: 'Ingreso' | 'Gasto') {
  await form.getByRole('button', { name: `Guardar ${kind.toLowerCase()}` }).click();
  await expect(form).toHaveCount(0);
}

export function entryLine(page: Page, text: string): Locator {
  return page.getByRole('row').or(page.getByRole('listitem')).filter({ hasText: text });
}

export async function pickAccount(form: Locator, name: string) {
  await form.getByRole('radio', { name: new RegExp(`^${name}( |$)`) }).check({ force: true });
}

export async function accountBalances(page: Page): Promise<Locator> {
  return page.getByRole('region', { name: 'Saldos por cuenta' });
}

export async function openAccountTransfer(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Trasladar entre cuentas' }).click();
  return page.getByRole('dialog', { name: 'Trasladar entre cuentas' });
}

export type Income = { kind: 'Diezmo' | 'Ofrenda'; amount: string; account?: string; member?: string; concept?: string };

export async function recordIncome(page: Page, { kind, amount, account = 'Efectivo', member, concept }: Income) {
  const form = await openRecord(page, 'Ingreso');
  await pickFund(form, kind);
  if (member) {
    await form.getByLabel(kind === 'Ofrenda' ? '¿De quién? (opcional)' : 'Miembro que diezma').fill(member.slice(0, 5));
    await form.getByRole('option', { name: new RegExp(member) }).click();
  } else if (kind === 'Diezmo') {
    await form.getByRole('checkbox', { name: 'Anónimo' }).check();
  }
  await form.getByLabel('Monto').pressSequentially(amount);
  await pickAccount(form, account);
  if (concept) await form.getByLabel('Concepto').fill(concept);
  if (kind === 'Diezmo') {
    await form.getByRole('button', { name: 'Guardar ingreso' }).click();
    await expect(form.getByRole('status')).toHaveText(/Ingreso guardado/);
    await form.getByRole('button', { name: 'Cerrar sin guardar' }).click();
    await expect(form).toHaveCount(0);
  } else {
    await save(form, 'Ingreso');
  }
  const shown = `$${amount.replace(/\B(?=(\d{3})+$)/g, '.')}`;
  await expect(entryLine(page, concept ?? shown).first()).toBeVisible();
}

export async function recordInTheBook(page: Page, ...incomes: Income[]) {
  await page.goto('/libro');
  for (const income of incomes) await recordIncome(page, income);
}
