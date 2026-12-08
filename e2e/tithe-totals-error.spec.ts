import { expect, test, type Locator, type Page } from '@playwright/test';
import { addMember, countEnvelope } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { openRecord, pickFund } from './ledger-page';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

/** Issue 126: when the totals of tithes cannot be loaded again, the screen says so instead of keeping the old ones. */

const totalsOf = (scope: Page | Locator) => scope.getByRole('region', { name: 'Totales de diezmos' });

/**
 * The next server action (the save) reaches the server; the ones after it (the
 * screen asking again) do not, until the returned function is called.
 */
async function cutAfterSaving(page: Page) {
  let actions = 0;
  await page.route('**/*', (route) => {
    if (!route.request().headers()['next-action']) return route.fallback();
    actions += 1;
    return actions === 1 ? route.fallback() : route.abort('internetdisconnected');
  });
  return () => page.unrouteAll();
}

/** Light and dark, for the pull request. */
async function bothThemes(page: Page, path: (name: string) => string, name: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: path(`${name}-${colorScheme}.png`) });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

test('totales de diezmos sin conexión: says they did not load, and retrying brings them back', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('SinTotales', 'Rosa Sin Red', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  for (const name of ['Familia Ríos Prueba', 'Marta Inventada']) await addMember(page, name);
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();

  const envelopes = page.getByRole('region', { name: 'Sobres' });
  const totals = totalsOf(page);
  const fortnight = totals.getByTestId('fortnight-tithes');
  await countEnvelope(envelopes, 'Familia Ríos Prueba', '120000');
  await expect(fortnight).toHaveText('$120.000');

  let restore = await cutAfterSaving(page);
  await envelopes.getByLabel('Miembro que diezma').fill('marta');
  await envelopes.getByRole('option', { name: /Marta Inventada/ }).click();
  await envelopes.getByLabel('Monto').pressSequentially('80000');
  await envelopes.getByRole('button', { name: 'Guardar sobre' }).click();

  await expect(page.getByText('No pudimos cargar los sobres')).toBeVisible();
  await expect(page.getByText('Revise la conexión a internet e intente de nuevo.')).toBeVisible();
  // The envelope was saved, and it is still said so: nobody records it twice.
  await expect(page.getByRole('status').filter({ hasText: 'Sobre guardado.' })).toBeVisible();
  // No old figure stays as if it were the current one.
  await expect(totals.getByText('Diezmos de la quincena')).toBeVisible();
  await expect(fortnight).toHaveCount(0);
  await expect(totals.getByTestId('previous-tithes-balance')).toHaveCount(0);
  await expect(envelopes.getByTestId('envelopes-total')).toHaveCount(0);
  await expect(envelopes.getByRole('button', { name: 'Guardar sobre' })).toBeHidden();
  await expectNoSidewaysScroll(page);
  await totals.scrollIntoViewIfNeeded();
  await bothThemes(page, (file) => testInfo.outputPath(file), 'no-cargo-sobres');

  // Still without a connection, it keeps saying so.
  await page.getByRole('button', { name: 'Intentar de nuevo' }).click();
  await expect(page.getByText('No pudimos cargar los sobres')).toBeVisible();
  await expect(fortnight).toHaveCount(0);

  await restore();
  await page.getByRole('button', { name: 'Intentar de nuevo' }).click();
  await expect(fortnight).toHaveText('$200.000');
  await expect(page.getByText('No pudimos cargar los sobres')).toHaveCount(0);
  await expect(envelopes.getByTestId('envelopes-total')).toHaveText('$200.000');
  await expect(envelopes.getByRole('button', { name: 'Guardar sobre' })).toBeVisible();

  // «Nuevo ingreso»: the form stays, only its totals say they did not load.
  await page.goto('/libro');
  const form = await openRecord(page, 'Ingreso');
  await pickFund(form, 'Diezmos');
  await expect(totalsOf(form).getByTestId('fortnight-tithes')).toHaveText('$200.000');
  restore = await cutAfterSaving(page);
  await form.getByRole('radio', { name: 'Transferencia' }).check({ force: true });
  await form.getByLabel('Miembro que diezma').fill('rios');
  await form.getByRole('option', { name: /Familia Ríos Prueba/ }).click();
  await form.getByLabel('Monto').pressSequentially('50000');
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();

  await expect(form.getByText('No pudimos cargar los totales de diezmos')).toBeVisible();
  await expect(totalsOf(form).getByTestId('fortnight-tithes')).toHaveCount(0);
  await expect(totalsOf(form).getByTestId('previous-tithes-balance')).toHaveCount(0);
  await expect(form.getByRole('button', { name: 'Guardar ingreso' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await totalsOf(form).scrollIntoViewIfNeeded();
  await bothThemes(page, (file) => testInfo.outputPath(file), 'no-cargo-ingreso');

  await restore();
  await form.getByRole('button', { name: 'Intentar de nuevo' }).click();
  await expect(totalsOf(form).getByTestId('fortnight-tithes')).toHaveText('$250.000');
  await expect(form.getByText('No pudimos cargar los totales de diezmos')).toHaveCount(0);
});
