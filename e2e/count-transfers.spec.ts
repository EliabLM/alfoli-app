import { expect, test, type Locator } from '@playwright/test';
import { addMember, showPart } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { entryLine, openRecord, pickAccount, pickFund, save } from './ledger-page';
import { goTo } from './navigation';
import { bothThemes } from './offline';
import { addPastorNequi, registerChurch, signInAndAccept } from './own-church';

/** Issue 130: the transfers of the meeting are recorded from the count. */

async function pickKind(transfers: Locator, kind: 'Diezmo' | 'Ofrenda') {
  const radio = transfers.getByRole('radio', { name: kind, exact: true });
  // In the middle of the screen: at the top of a phone it would be under the fixed tabs.
  await radio.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await radio.check({ force: true });
}

test('transferencias: se registran desde el conteo, se ven con las del libro, se corrigen y el pastor solo las ve', async ({ page, context }, testInfo) => {
  // A long journey in one test: on a loaded machine the whole of it does not fit
  // in the default 30 s. Each expect keeps its own 5 s.
  test.slow();
  const tag = `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`;
  const church = registerChurch('Transferencias', 'Rosa Transferencias', tag);
  await addPastorNequi(church.email);
  await signInAndAccept(page, church);
  await addMember(page, 'Marta Inventada');

  // One recorded in the book before the meeting.
  await page.goto('/libro');
  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('20000');
  await pickFund(income, 'Ofrendas');
  await pickAccount(income, 'Nequi del tesorero');
  await save(income, 'Ingreso');

  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const transfers = page.getByRole('region', { name: 'Transferencias' });
  await showPart(page, 'Transferencias');
  const lines = transfers.getByRole('listitem');
  await expect(transfers).toContainText('Lo que llegó a las cuentas digitales. Cada una queda en la cuenta a la que llegó.');
  await expect(lines).toHaveCount(1);
  await expect(lines.first()).toContainText('Desde el libro');
  const form = transfers.getByRole('form', { name: 'Transferencia' });
  const search = transfers.getByLabel('Miembro que diezma');
  const amount = transfers.getByLabel('Monto');
  const arrivedAt = transfers.getByRole('radiogroup', { name: 'Cuenta a la que llegó' });
  const byAccount = transfers.getByTestId('transfers-by-account');
  // Never Efectivo; «Nequi del tesorero» proposed.
  await expect(arrivedAt.getByRole('radio')).toHaveCount(2);
  await expect(arrivedAt.getByRole('radio', { name: /^Nequi del tesorero/ })).toBeChecked();

  await form.getByRole('button', { name: 'Guardar transferencia' }).click();
  await expect(form).toContainText('Elija el miembro o marque Anónimo.');
  await expect(form).toContainText('Escriba un monto mayor que cero.');

  // A tithe with its member, only with the keyboard, as the envelopes.
  await search.fill('Marta');
  await search.press('Enter');
  await expect(amount).toBeFocused();
  await amount.pressSequentially('200000');
  await amount.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Transferencia guardada en Nequi del tesorero.' })).toBeVisible();
  await expect(lines).toHaveCount(2);
  await expect(lines.first()).toContainText('Marta Inventada');
  await expect(lines.first()).toContainText('Diezmo · Llegó a Nequi del tesorero');
  await expect(lines.first()).toContainText('Desde el conteo');
  await expect(amount).toHaveValue('');
  await expect(search).toBeFocused();

  // An anonymous one that arrived in the pastor's Nequi: the first option of the search.
  await search.press('Enter');
  await expect(amount).toBeFocused();
  await amount.pressSequentially('80000');
  await pickAccount(arrivedAt, 'Nequi del pastor');
  await transfers.getByRole('button', { name: 'Guardar transferencia' }).click();
  await expect(lines).toHaveCount(3);
  await expect(lines.first()).toContainText('Diezmo anónimo');
  await expect(lines.first()).toContainText('Llegó a Nequi del pastor');
  await expect(page.getByRole('status').filter({ hasText: 'Transferencia guardada en Nequi del pastor.' })).toBeVisible();
  // The next one proposes «Nequi del tesorero» again.
  await expect(arrivedAt.getByRole('radio', { name: /^Nequi del tesorero/ })).toBeChecked();
  await expect(search).toBeFocused();

  // An offering, with an optional concept.
  await pickKind(transfers, 'Ofrenda');
  await expect(search).toHaveCount(0);
  const concept = transfers.getByLabel('Concepto (opcional)');
  await concept.fill('Ofrenda misionera');
  await concept.press('Enter');
  await expect(amount).toBeFocused();
  await amount.pressSequentially('150000');
  await amount.press('Enter');
  await expect(lines).toHaveCount(4);
  await expect(lines.first()).toContainText('Ofrenda misionera');
  await expect(lines.first()).toContainText('Ofrenda · Llegó a Nequi del tesorero');
  await expect(concept).toBeFocused();
  await expect(transfers.getByRole('radio', { name: 'Ofrenda', exact: true })).toBeChecked();
  await expect(transfers.getByTestId('transfers-tithes')).toHaveText('$280.000');
  await expect(transfers.getByTestId('transfers-offerings')).toHaveText('$170.000');
  await expect(byAccount).toContainText('En Nequi del tesorero$370.000');
  await expect(byAccount).toContainText('En Nequi del pastor$80.000');
  await expect(byAccount).toContainText('Total transferencias$450.000');
  await expectNoSidewaysScroll(page);
  await transfers.scrollIntoViewIfNeeded();
  await bothThemes(page, (file) => testInfo.outputPath(file), 'transferencias');
  await pickKind(transfers, 'Diezmo');
  await bothThemes(page, (file) => testInfo.outputPath(file), 'transferencias-diezmo');

  // A pending one is corrected from here, and comes back to the meeting.
  await transfers.getByRole('link', { name: 'Corregir Marta Inventada' }).click();
  await expect(page.getByRole('heading', { name: 'Editar movimiento' })).toBeVisible();
  await page.getByLabel('Monto').fill('');
  await page.getByLabel('Monto').pressSequentially('210000');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page).toHaveURL(/\/conciliacion$/);
  await showPart(page, 'Transferencias');
  await expect(transfers.getByTestId('transfers-tithes')).toHaveText('$290.000');
  await expect(lines.filter({ hasText: 'Marta Inventada' })).toContainText('Desde el conteo');

  // They are in the book, in the treasurer's Nequi.
  await page.goto('/libro');
  await expect(entryLine(page, 'Ofrenda misionera')).toContainText('Nequi del tesorero');

  // The pastor sees the list and the totals, without the form.
  const pastor = { email: `pastor-${tag.replace(/\W+/g, '-')}@ejemplo.test`, password: 'clave-del-pastor-1' };
  await goTo(page, 'Equipo');
  await page.getByRole('button', { name: 'Invitar a un pastor' }).filter({ visible: true }).click();
  const invite = page.getByRole('dialog', { name: 'Invitar a un pastor' });
  await invite.getByLabel('Correo del pastor').fill(pastor.email);
  await invite.getByRole('button', { name: 'Crear invitación' }).click();
  const link = await page.getByRole('dialog', { name: 'Invitación lista' }).getByLabel('Enlace de la invitación').inputValue();
  await context.clearCookies();
  await page.goto(link);
  await page.getByLabel('Su nombre').fill('Elena Pastora Ejemplo');
  await page.getByLabel('Cree una clave').fill(pastor.password);
  await page.getByRole('button', { name: 'Crear clave y entrar' }).click();
  await expect(page.getByRole('heading', { name: church.name })).toBeVisible();

  // goTo looks at the menu as it is: wait for it after signing in.
  await expect(page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Actas', exact: true })).toBeVisible();
  await goTo(page, 'Actas');
  await showPart(page, 'Transferencias');
  await expect(lines).toHaveCount(4);
  await expect(transfers.getByTestId('transfers-tithes')).toHaveText('$290.000');
  await expect(transfers.getByRole('form')).toHaveCount(0);
  await expect(transfers.getByRole('radio')).toHaveCount(0);
  await expect(transfers.getByRole('button')).toHaveCount(0);
  await expect(transfers.getByRole('link')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
});
