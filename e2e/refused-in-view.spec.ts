import { expect, test, type Locator, type Page } from '@playwright/test';
import { openRecord, pickFund } from './ledger-page';
import { registerChurch, signInAndAccept } from './own-church';

const MESSAGE = 'El concepto debe tener como máximo 200 caracteres.';

async function refusedIncome(page: Page, tag: string): Promise<Locator> {
  const church = registerChurch('Rechazo', 'Rosa Rechazo', tag);
  await signInAndAccept(page, church);
  await page.goto('/libro');
  const panel = await openRecord(page, 'Ingreso');
  await panel.getByLabel('Monto').pressSequentially('20000');
  await pickFund(panel, 'Ofrenda');
  await panel.getByLabel('Concepto').fill('x'.repeat(201));
  return panel;
}

const fields = (panel: Locator) => panel.locator('form > div').filter({ has: panel.page().getByLabel('Monto') });

test.describe('phone of 390 px', () => {
  test.use({ viewport: { width: 390, height: 640 } });
  test.skip(({ isMobile }) => !isMobile, 'phone viewport only');

  test('the refusal of the server shows whole without scrolling (#149)', async ({ page }, testInfo) => {
    const panel = await refusedIncome(page, `${testInfo.retry} ${Date.now()}`);
    const button = panel.getByRole('button', { name: 'Guardar ingreso' });

    await button.click();
    const alert = panel.getByRole('alert');
    await expect(alert).toHaveText(MESSAGE);
    await expect(alert).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath('rechazo.png') });

    await fields(panel).evaluate((element) => element.scrollTo(0, 0));
    await expect(alert).not.toBeInViewport({ ratio: 1 });
    await button.click();
    await expect(alert).toBeInViewport({ ratio: 1 });
  });
});

test('on a laptop a refusal leaves the panel where it was (#149)', async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, 'desktop viewport only');
  const panel = await refusedIncome(page, `${testInfo.retry} ${Date.now()}`);
  await page.setViewportSize({ width: 1280, height: 480 });
  await fields(panel).evaluate((element) => element.scrollTo(0, 0));
  expect(await fields(panel).evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);

  await panel.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(panel.getByRole('alert')).toHaveText(MESSAGE);
  expect(await fields(panel).evaluate((element) => element.scrollTop)).toBe(0);
  await page.screenshot({ path: testInfo.outputPath('rechazo.png') });
});
