import { expect, type Locator, type Page } from '@playwright/test';

/** No page may scroll sideways: on a phone that is the first sign of a broken layout. */
export async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

/** The icon and the text of a button or link stay inside it: nothing is cut off. */
export async function expectContentToFit(control: Locator) {
  await expect(control).toBeVisible();
  const spill = await control.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const content = document.createRange();
    content.selectNodeContents(element);
    const inside = content.getBoundingClientRect();
    return Math.max(box.left - inside.left, inside.right - box.right);
  });
  expect(spill, 'pixels of content outside the control').toBeLessThanOrEqual(0);
}
