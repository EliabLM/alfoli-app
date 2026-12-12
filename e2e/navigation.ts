import { expect, type Page } from '@playwright/test';
import { isPhone } from './ledger-page';

export async function goTo(page: Page, section: string) {
  const menu = page.getByRole('navigation', { name: 'Principal' });
  const link = menu.getByRole('link', { name: section, exact: true });
  await expect(menu).toBeVisible();
  if ((await link.count()) === 0) {
    await page.getByRole('link', { name: 'Más', exact: true }).click();
    await page.getByRole('main').getByRole('link', { name: section, exact: true }).click();
    return;
  }
  await link.click();
}

export async function signOut(page: Page) {
  const button = page.getByRole('button', { name: 'Cerrar sesión', exact: true });
  if (isPhone(page) && (await button.count()) === 0) {
    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Más', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Más' })).toBeVisible();
  }
  await button.click();
  await expect(page).toHaveURL(/\/login$/);
}
