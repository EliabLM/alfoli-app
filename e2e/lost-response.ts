import { expect, type Locator, type Page } from '@playwright/test';

export async function sendLosingTheResponse(page: Page, form: Locator, button: string) {
  let lost = false;
  await page.route('**/*', async (route) => {
    if (lost || !route.request().headers()['next-action']) return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort('internetdisconnected');
  });
  await form.getByRole('button', { name: button }).click();
  await expect(form.getByRole('alert')).toContainText('No sabemos si se guardó');
  await page.unrouteAll();
}
