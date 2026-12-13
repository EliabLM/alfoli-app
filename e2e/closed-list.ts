import type { Page } from '@playwright/test';

export const closedList = (page: Page) => page.getByRole('region', { name: 'Conciliaciones cerradas' });

export function latestClosed(page: Page) {
  const list = closedList(page);
  return list.getByRole('listitem').or(list.getByRole('row')).filter({ has: page.getByRole('link') }).first();
}
