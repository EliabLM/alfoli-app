import { expect, test, type Page } from '@playwright/test';
import { addMember, countEnvelope, countOffering, showPart } from './count-page';
import { expectNoSidewaysScroll } from './layout';
import { isPhone, openRecord, pickFund, save } from './ledger-page';
import { goTo } from './navigation';
import { bothThemes } from './offline';
import { registerChurch, signInAndAccept } from './own-church';

/** Issue 131: the counted cash (efectivo contado) of the reconciliation. */

const MEMBER = 'Familia Ríos Prueba';

async function closeMeeting(page: Page, treasurer: string) {
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Abrir conciliación' })).toBeVisible();
}

test('efectivo contado: faltan, cuadra al registrar el sobre, sobran, queda en el acta y el pastor solo lo ve', async ({
  page,
  context,
}, testInfo) => {
  // A long journey in one test: on a loaded machine the whole of it does not fit
  // in the default 30 s. Each expect keeps its own 5 s.
  test.slow();
  const tag = `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`;
  const church = registerChurch('Contado', 'Rosa Contado', tag);
  await signInAndAccept(page, church);
  await addMember(page, MEMBER);

  // A cash offering recorded in the book before the meeting.
  await page.goto('/libro');
  const income = await openRecord(page, 'Ingreso');
  await income.getByLabel('Monto').pressSequentially('20000');
  await pickFund(income, 'Ofrendas');
  await save(income, 'Ingreso');

  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const counted = page.getByRole('region', { name: 'Efectivo contado' });
  const status = counted.getByTestId('counted-cash-status');
  await showPart(page, 'Efectivo contado');
  await expect(status).toHaveText('Anote el efectivo contado');
  await counted.getByRole('button', { name: 'Guardar efectivo contado' }).click();
  await expect(counted.getByRole('alert')).toHaveText('Escriba el total de billetes.');

  const envelopes = page.getByRole('region', { name: 'Sobres' });
  await countEnvelope(envelopes, MEMBER, '100000');
  await countOffering(page.getByRole('region', { name: 'Ofrendas en efectivo' }), '300000');
  await showPart(page, 'Efectivo contado');
  await counted.getByLabel('Billetes contados').pressSequentially('470000');
  await counted.getByRole('button', { name: 'Guardar efectivo contado' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Efectivo contado guardado.' })).toBeVisible();
  await expect(status).toHaveText('Faltan $50.000 por registrar');
  await expect(counted.getByTestId('counted-cash-amount')).toHaveText('$470.000');
  // The offering of the book is in the breakdown, with its name.
  const breakdown = counted.getByTestId('cash-breakdown');
  await expect(breakdown).toContainText('Sobres$100.000');
  await expect(breakdown).toContainText('Ofrendas en efectivo$300.000');
  await expect(breakdown).toContainText('Otros ingresos en efectivo del libro');
  await expect(breakdown).toContainText('· Ofrendas$20.000');
  await expect(breakdown).toContainText('Registrado en efectivo$420.000');

  // On a phone a line at the top keeps saying how it goes, and takes to its tab.
  const line = page.getByRole('button', { name: /^Efectivo contado: / });
  if (isPhone(page)) {
    await showPart(page, 'Sobres');
    await envelopes.getByTestId('envelopes-total').evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await expect(line).toHaveText('Efectivo contado: Faltan $50.000 por registrar');
    await expect(line).toBeInViewport({ ratio: 1 });
    await bothThemes(page, (file) => testInfo.outputPath(file), 'contado-linea');
    await line.click();
    await expect(status).toBeInViewport();
  } else {
    await expect(line).toBeHidden();
  }
  await expectNoSidewaysScroll(page);
  await counted.scrollIntoViewIfNeeded();
  await bothThemes(page, (file) => testInfo.outputPath(file), 'contado-faltan');

  // The envelope that was missing.
  await countEnvelope(envelopes, MEMBER, '50000');
  await showPart(page, 'Efectivo contado');
  await expect(status).toHaveText('Cuadra');
  await counted.scrollIntoViewIfNeeded();
  await bothThemes(page, (file) => testInfo.outputPath(file), 'contado-cuadra');

  // Corrected while the reconciliation is open.
  await counted.getByRole('button', { name: 'Corregir' }).click();
  await expect(counted.getByLabel('Billetes contados')).toHaveValue('470.000');
  await counted.getByLabel('Billetes contados').fill('');
  await counted.getByLabel('Billetes contados').pressSequentially('460000');
  await counted.getByRole('button', { name: 'Guardar efectivo contado' }).click();
  await expect(status).toHaveText('Sobran $10.000');

  // A difference does not keep it from closing, and the minutes keep it.
  await closeMeeting(page, church.treasurer);
  await page.getByRole('region', { name: 'Conciliaciones cerradas' }).getByRole('link', { name: /Ver acta/ }).click();
  const minutes = page.getByRole('region', { name: 'Control' }).getByRole('group', { name: 'Efectivo contado' });
  await expect(minutes).toContainText('$460.000');
  await expect(minutes).toContainText('$470.000');
  await expect(minutes).toContainText('Sobran $10.000');
  await expectNoSidewaysScroll(page);
  await minutes.scrollIntoViewIfNeeded();
  await bothThemes(page, (file) => testInfo.outputPath(file), 'contado-acta');

  // The pastor sees the amount and the comparison, without the form.
  await page.goto('/conciliacion');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  await countOffering(page.getByRole('region', { name: 'Ofrendas en efectivo' }), '30000');
  await showPart(page, 'Efectivo contado');
  await counted.getByLabel('Billetes contados').pressSequentially('30000');
  await counted.getByRole('button', { name: 'Guardar efectivo contado' }).click();
  await expect(status).toHaveText('Cuadra');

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
  await expect(page.getByRole('heading', { name: church.name, exact: true })).toBeVisible();
  // goTo looks at the menu as it is: wait for it after signing in.
  await expect(page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Actas', exact: true })).toBeVisible();
  await goTo(page, 'Actas');
  await showPart(page, 'Efectivo contado');
  await expect(counted.getByTestId('counted-cash-amount')).toHaveText('$30.000');
  await expect(status).toHaveText('Cuadra');
  await expect(counted.getByRole('button')).toHaveCount(0);
  await expect(counted.getByRole('textbox')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
});
