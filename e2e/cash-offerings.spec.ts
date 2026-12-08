import { expect, test } from '@playwright/test';
import { countOffering, showPart } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { openRecord, pickFund, save } from './ledger-page';
import { goTo } from './navigation';
import { bothThemes } from './offline';
import { registerChurch, signInAndAccept } from './own-church';

/** Issue 129: several cash offerings in the count of one reconciliation. */

test('ofrendas en efectivo: se anotan varias, se corrigen y se borran, y el pastor solo las ve', async ({ page, context }, testInfo) => {
  // A long journey in one test: on a loaded machine the whole of it does not fit
  // in the default 30 s. Each expect keeps its own 5 s.
  test.slow();
  const tag = `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`;
  const church = registerChurch('Ofrendas', 'Rosa Ofrendas', tag);
  await signInAndAccept(page, church);

  // A cash offering recorded in the book before the meeting.
  await page.goto('/libro');
  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('20000');
  await pickFund(income, 'Ofrendas');
  await save(income, 'Ingreso');

  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const offerings = page.getByRole('region', { name: 'Ofrendas en efectivo' });
  await showPart(page, 'Ofrendas');
  await expect(offerings).toContainText('Aún no hay ofrendas en efectivo en esta quincena.');
  await expect(page.getByText('No las cuente otra vez')).toHaveCount(0);

  await offerings.getByRole('button', { name: 'Guardar ofrenda' }).click();
  await expect(offerings.getByRole('alert')).toHaveText('Escriba un monto mayor que cero.');

  await countOffering(offerings, '486000');
  await expect(page.getByRole('status').filter({ hasText: 'Ofrenda guardada.' })).toBeVisible();
  await countOffering(offerings, '300000', 'Ofrenda Ferretería de Prueba');
  const lines = offerings.getByRole('listitem');
  await expect(lines).toHaveCount(2);
  await expect(lines.nth(0)).toContainText('Ofrenda suelta');
  await expect(lines.nth(0)).toContainText('$486.000');
  await expect(lines.nth(1)).toContainText('Ofrenda Ferretería de Prueba');
  await expect(offerings).toContainText('2 ofrendas');
  await expect(offerings.getByTestId('loose-cash-total')).toHaveText('$786.000');

  // Corrected without leaving the count.
  await offerings.getByRole('button', { name: 'Corregir Ofrenda Ferretería de Prueba' }).click();
  await expect(offerings).toContainText('Corrigiendo "Ofrenda Ferretería de Prueba".');
  await expect(offerings.getByLabel('Monto')).toHaveValue('300.000');
  await offerings.getByLabel('Monto').fill('');
  await offerings.getByLabel('Monto').pressSequentially('250000');
  await offerings.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Ofrenda corregida.' })).toBeVisible();
  await expect(offerings.getByTestId('loose-cash-total')).toHaveText('$736.000');
  await expect(lines).toHaveCount(2);
  await expectNoSidewaysScroll(page);
  await offerings.scrollIntoViewIfNeeded();
  await bothThemes(page, (file) => testInfo.outputPath(file), 'ofrendas');

  // Deleting asks first.
  await offerings.getByRole('button', { name: 'Borrar Ofrenda suelta' }).click();
  const dialog = page.getByRole('alertdialog', { name: '¿Borrar "Ofrenda suelta"?' });
  await expect(dialog).toContainText('Sale del conteo y del libro, y el total de ofrendas baja $486.000.');
  await bothThemes(page, (file) => testInfo.outputPath(file), 'ofrendas-borrar');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(lines).toHaveCount(2);
  await offerings.getByRole('button', { name: 'Borrar Ofrenda suelta' }).click();
  await dialog.getByRole('button', { name: 'Borrar', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Ofrenda borrada.' })).toBeVisible();
  await expect(lines).toHaveCount(1);
  await expect(offerings).toContainText('1 ofrenda');
  await expect(offerings.getByTestId('loose-cash-total')).toHaveText('$250.000');

  // The pastor sees the list, without forms.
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
  await expect(page.getByText('Usted ve el conteo en modo de solo lectura.')).toBeVisible();
  await showPart(page, 'Ofrendas');
  await expect(offerings.getByRole('listitem')).toContainText('Ofrenda Ferretería de Prueba');
  await expect(offerings.getByTestId('loose-cash-total')).toHaveText('$250.000');
  await expect(offerings.getByRole('button')).toHaveCount(0);
  await expect(offerings.getByRole('textbox')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
});
