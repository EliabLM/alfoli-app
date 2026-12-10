import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The book as the Design draws it (ALF-29): a table on a laptop, a list by day
 * on a phone, and "Registrar movimiento" in a side panel or a full screen.
 */

/** Below the `md` breakpoint the page is the phone version. */
export function isPhone(page: Page): boolean {
  return (page.viewportSize()?.width ?? 1280) < 768;
}

/**
 * Opens "Registrar movimiento" for an income or an expense: on a laptop with
 * its own button, on a phone with the Registrar button and the kind's tab.
 * Returns once the panel shows the form of that kind.
 */
export async function openRecord(page: Page, kind: 'Ingreso' | 'Gasto'): Promise<Locator> {
  await expect(page.getByRole('heading', { name: 'Libro', exact: true })).toBeVisible();
  if (isPhone(page)) {
    // The empty book has no Registrar button: its card offers "Registrar un movimiento".
    // One locator for both, so the click finds whichever is there when it happens:
    // after the first save the card stays until the book loads again (issue 195).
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

/** Waits for the save button of the kind: the panel is open on its form. */
async function ready(dialog: Locator, kind: 'Ingreso' | 'Gasto'): Promise<Locator> {
  await expect(dialog.getByRole('button', { name: `Guardar ${kind.toLowerCase()}` })).toBeVisible();
  return dialog;
}

/** Picks a fund chip: the label of a visually hidden radio. */
export async function pickFund(form: Locator, name: string) {
  await form.getByRole('radio', { name, exact: true }).check({ force: true });
}

/** Saves the form and waits for it to close. */
export async function save(form: Locator, kind: 'Ingreso' | 'Gasto') {
  await form.getByRole('button', { name: `Guardar ${kind.toLowerCase()}` }).click();
  await expect(form).toHaveCount(0);
}

/** A line of the book: a row of the table on a laptop, an item of the day's list on a phone. */
export function entryLine(page: Page, text: string): Locator {
  return page.getByRole('row').or(page.getByRole('listitem')).filter({ hasText: text });
}

/** Picks an account of the form: a visually hidden radio whose label also says its balance. */
export async function pickAccount(form: Locator, name: string) {
  await form.getByRole('radio', { name: new RegExp(`^${name}( |$)`) }).check({ force: true });
}

/** The balances of a fund or an account; on a phone, behind their tab. */
async function balances(page: Page, tab: 'Por fondo' | 'Por cuenta', region: string): Promise<Locator> {
  if (isPhone(page)) await page.getByRole('tab', { name: tab }).click();
  return page.getByRole('region', { name: region });
}

export const fundBalances = (page: Page) => balances(page, 'Por fondo', 'Saldos por fondo');
export const accountBalances = (page: Page) => balances(page, 'Por cuenta', 'Saldos por cuenta');

/** Opens «Trasladar entre cuentas»: a full screen on a phone, the side panel on a laptop. */
export async function openAccountTransfer(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Trasladar entre cuentas' }).click();
  return page.getByRole('dialog', { name: 'Trasladar entre cuentas' });
}
