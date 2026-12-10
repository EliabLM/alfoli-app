import { expect, type Page } from '@playwright/test';
import { isPhone } from './ledger-page';

/**
 * Opens a section the way the user does: from the side menu on a laptop, from
 * the bottom bar on a phone, and through Más when the section is not in the bar.
 */
export async function goTo(page: Page, section: string) {
  const menu = page.getByRole('navigation', { name: 'Principal' });
  const link = menu.getByRole('link', { name: section, exact: true });
  // `count` does not wait: without the menu on screen, every section looks missing from it.
  await expect(menu).toBeVisible();
  if ((await link.count()) === 0) {
    await page.getByRole('link', { name: 'Más', exact: true }).click();
    await page.getByRole('main').getByRole('link', { name: section, exact: true }).click();
    return;
  }
  await link.click();
}

/** Signs out with «Cerrar sesión»: in the foot of the side menu on a laptop, in Más on a phone. */
export async function signOut(page: Page) {
  const button = page.getByRole('button', { name: 'Cerrar sesión', exact: true });
  // Only a phone has to go to Más; `count` does not wait, so a laptop never asks it.
  if (isPhone(page) && (await button.count()) === 0) {
    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Más', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Más' })).toBeVisible();
  }
  await button.click();
  // The click returns before the session is closed: navigating away right then
  // cuts the request short and the next step finds the user still signed in.
  await expect(page).toHaveURL(/\/login$/);
}
