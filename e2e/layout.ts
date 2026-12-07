import { expect, type Page } from '@playwright/test';

/** No page may scroll sideways: on a phone that is the first sign of a broken layout. */
export async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}
