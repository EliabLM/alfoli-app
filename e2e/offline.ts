import type { Page } from '@playwright/test';

/**
 * The next server action (the save) reaches the server; the ones after it (the
 * screen asking again) do not, until the returned function is called.
 */
export async function cutAfterSaving(page: Page) {
  let actions = 0;
  await page.route('**/*', (route) => {
    if (!route.request().headers()['next-action']) return route.fallback();
    actions += 1;
    return actions === 1 ? route.fallback() : route.abort('internetdisconnected');
  });
  return () => page.unrouteAll();
}

/** Light and dark, for the pull request. */
export async function bothThemes(page: Page, path: (name: string) => string, name: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: path(`${name}-${colorScheme}.png`) });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}
