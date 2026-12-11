import { expect, test, type Locator, type Page } from '@playwright/test';
import { addMember, countEnvelope } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { isPhone, openRecord, pickFund } from './ledger-page';
import { goTo } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

/** Spec 113, stories 34 to 38: the totals of tithes at hand while recording them. */

const totalsOf = (scope: Page | Locator) => scope.getByRole('region', { name: 'Totales de diezmos' });

async function closeMeeting(page: Page, treasurer: string) {
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Abrir conciliación' })).toBeVisible();
}

/** Light and dark, for the pull request. */
async function bothThemes(page: Page, path: (name: string) => string, name: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: path(`${name}-${colorScheme}.png`) });
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

test('totales de diezmos: the fortnight goes up with each envelope and the previous balance stays', async ({
  page,
  context,
}, testInfo) => {
  test.slow();
  const tag = `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`;
  const church = registerChurch('Totales', 'Rosa Totales', tag);
  await signInAndAccept(page, church);
  // One member per envelope: the list is searched by name.
  for (const name of ['Familia Ríos Prueba', 'Marta Inventada', 'Mario Inventado', 'Sara Ficticia', 'Julio Ficticio']) {
    await addMember(page, name);
  }
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();

  const totals = totalsOf(page);
  const fortnight = totals.getByTestId('fortnight-tithes');
  const previous = totals.getByTestId('previous-tithes-balance');
  const envelopes = page.getByRole('region', { name: 'Sobres' });
  await expect(totals.getByText('Diezmos de la quincena')).toBeVisible();
  await expect(totals.getByText('Saldo anterior del fondo General')).toBeVisible();
  await expect(fortnight).toHaveText('$0');
  await expect(previous).toHaveText('$0');
  await expect(totals.getByText('En todas las cuentas, saldo inicial')).toBeVisible();

  // It goes up on saving, without loading the page again.
  await page.evaluate(() => Object.assign(window, { notReloaded: true }));
  await countEnvelope(envelopes, 'Familia Ríos Prueba', '120000');
  await expect(fortnight).toHaveText('$120.000');
  await countEnvelope(envelopes, 'Marta Inventada', '80000');
  await expect(fortnight).toHaveText('$200.000');
  await expect(totals.getByText('Sobres $200.000 · transferencias $0')).toBeVisible();
  await expect(previous).toHaveText('$0');
  expect(await page.evaluate(() => 'notReloaded' in window)).toBe(true);

  // «Nuevo ingreso»: only with the tithes fund, and the transfer adds to the fortnight.
  await page.goto('/libro');
  const form = await openRecord(page, 'Ingreso');
  await expect(totalsOf(form)).toHaveCount(0);
  await pickFund(form, 'Ofrenda');
  await expect(totalsOf(form)).toHaveCount(0);
  await pickFund(form, 'Diezmo');
  await expect(totalsOf(form).getByTestId('fortnight-tithes')).toHaveText('$200.000');
  await form.getByRole('radio', { name: /^Nequi del tesorero/ }).check({ force: true });
  await form.getByLabel('Miembro que diezma').fill('rios');
  await form.getByRole('option', { name: /Familia Ríos Prueba/ }).click();
  await form.getByLabel('Monto').pressSequentially('50000');
  await form.getByRole('button', { name: 'Guardar ingreso' }).click();
  await expect(totalsOf(form).getByTestId('fortnight-tithes')).toHaveText('$250.000');
  await expect(totalsOf(form).getByText('Sobres $200.000 · transferencias $50.000')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await totalsOf(form).scrollIntoViewIfNeeded();
  await bothThemes(page, (file) => testInfo.outputPath(file), 'totales-ingreso');

  // More envelopes, and the totals follow.
  await page.goto('/conciliacion');
  for (const [name, amount] of [['Mario Inventado', '1000'], ['Sara Ficticia', '2000'], ['Julio Ficticio', '3000']]) {
    await countEnvelope(envelopes, name, amount);
  }
  await expect(fortnight).toHaveText('$256.000');
  await expectNoSidewaysScroll(page);
  await totals.scrollIntoViewIfNeeded();
  await bothThemes(page, (file) => testInfo.outputPath(file), 'totales-sobres');
  // On a phone they scroll away: what stays at the top are the tabs and the line of the counted cash.
  if (isPhone(page)) {
    await envelopes.getByTestId('envelopes-total').evaluate((element) => element.scrollIntoView({ block: 'start' }));
    await expect(totals).not.toBeInViewport();
    expect((await page.getByTestId('count-bar').boundingBox())!.y).toBeLessThan(2);
    await expect(page.getByRole('button', { name: /^Efectivo contado: / })).toBeInViewport({ ratio: 1 });
  }

  // After closing, the previous balance is what the fund was left with: 256.000 less its 10 % truncated to thousands.
  await closeMeeting(page, church.treasurer);
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  await expect(previous).toHaveText('$231.000');
  await expect(totals.getByText(/En todas las cuentas, al cerrar la quincena del \d{1,2}-[a-z]{3}$/)).toBeVisible();
  await expect(fortnight).toHaveText('$0');

  // The pastor sees them too.
  await goTo(page, 'Equipo');
  await page.getByRole('button', { name: 'Invitar a un pastor' }).filter({ visible: true }).click();
  const invite = page.getByRole('dialog', { name: 'Invitar a un pastor' });
  const email = `pastor-totales-${tag.replace(/\W+/g, '-')}@ejemplo.test`;
  await invite.getByLabel('Correo del pastor').fill(email);
  await invite.getByRole('button', { name: 'Crear invitación' }).click();
  const link = await page.getByRole('dialog', { name: 'Invitación lista' }).getByLabel('Enlace de la invitación').inputValue();
  await context.clearCookies();
  await page.goto(link);
  await page.getByLabel('Su nombre').fill('Elena Pastora Ejemplo');
  await page.getByLabel('Cree una clave').fill('clave-del-pastor-1');
  await page.getByRole('button', { name: 'Crear clave y entrar' }).click();
  // Exact: the heading of the invitation also carries the name of the church.
  await expect(page.getByRole('heading', { name: church.name, exact: true })).toBeVisible();
  await goTo(page, 'Actas');
  await expect(previous).toHaveText('$231.000');
  await expect(fortnight).toHaveText('$0');
  await expect(envelopes.getByLabel('Miembro que diezma')).toHaveCount(0);
  await expect(envelopes.getByRole('checkbox', { name: 'Anónimo' })).toHaveCount(0);
});

test('conteo en un celular: the fixed bar does not hide the search the cursor goes back to', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'celular', 'Only a phone keeps the totals fixed.');
  const church = registerChurch('TotalesCelular', 'Rosa Celular', `${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await addMember(page, 'Familia Ríos Prueba');
  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const envelopes = page.getByRole('region', { name: 'Sobres' });
  // A short screen, as with the numeric keyboard open.
  await page.setViewportSize({ width: 390, height: 460 });
  await envelopes.getByLabel('Miembro que diezma').fill('rios');
  await envelopes.getByRole('option', { name: /Familia Ríos Prueba/ }).click();
  await envelopes.getByLabel('Monto').pressSequentially('10000');
  // The amount just under the fixed bar: the search is behind it.
  const { height } = (await page.getByTestId('count-bar').boundingBox())!;
  await envelopes.getByLabel('Monto').evaluate((element, top) => {
    window.scrollBy(0, element.getBoundingClientRect().top - top - 20);
  }, height);
  await page.keyboard.press('Enter');

  const search = envelopes.getByLabel('Miembro que diezma');
  await expect(search).toBeFocused();
  await expect
    .poll(() =>
      search.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === element;
      }),
    )
    .toBe(true);
});
