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
