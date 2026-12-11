import { expect, test, type Page } from '@playwright/test';
import { fortnightName, fortnightOf, skippedFortnights, skippedFortnightWarning } from '../src/domain/reconciliation';
import { localDate } from '../src/domain/time';
import { createDb } from '../src/server/db';
import {
  acceptInvitation,
  closeReconciliation,
  getMinutes,
  invitePastor,
  openReconciliation,
  reverseEntry,
} from '../src/server/treasury';
import { addMember, countEnvelope, countOffering, showPart } from './count-page';
import { expectContentToFit, expectNoSidewaysScroll } from './layout';
import { entryLine, openRecord, pickFund, save } from './ledger-page';
import { goTo, signOut } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

/** What the app cannot do from its screens, such as a meeting held weeks ago, is done through the service. */
async function withService<T>(email: string, work: (db: ReturnType<typeof createDb>, userId: string) => Promise<T>): Promise<T> {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return await work(db, id);
  } finally {
    await db.$disconnect();
  }
}

async function recordOffering(page: Page, concept: string, amount: string, date?: string) {
  const form = await openRecord(page, 'Ingreso');
  await form.getByLabel('Monto').pressSequentially(amount);
  await pickFund(form, 'Ofrenda');
  await form.getByLabel('Concepto').fill(concept);
  if (date) await form.getByLabel('Fecha').fill(date);
  await save(form, 'Ingreso');
  // The book reloads: wait for the line before the next one.
  await expect(entryLine(page, concept)).toBeVisible();
}

async function recordExpense(page: Page, concept: string, amount: string) {
  const form = await openRecord(page, 'Gasto');
  await form.getByLabel('Monto').pressSequentially(amount);
  await form.getByLabel('Ministerio').selectOption({ label: 'Administración' });
  await form.getByLabel('Concepto').fill(concept);
  await save(form, 'Gasto');
  await expect(entryLine(page, concept)).toBeVisible();
}

async function expectMinutes(page: Page, treasurer: string) {
  const fortnight = fortnightName(fortnightOf(localDate(new Date())));
  await expect(page.getByRole('heading', { level: 1, name: new RegExp(`Acta · ${fortnight}`, 'i') })).toBeVisible();
  await expect(page.getByRole('main').getByText(/^Reunión del /)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Presentes' })).toContainText(treasurer);

  // On top, the summary of the fortnight as the sheet of the meeting.
  const summary = page.getByRole('region', { name: 'Resumen de la quincena' });
  for (const [term, amount] of [
    ['Diezmos', '$0'],
    ['Ofrendas', '$300.000'],
    ['Total quincena', '$300.000'],
    ['Saldo anterior', '$0'],
    ['Total', '$300.000'],
    ['Repartido', '$0'],
    ['Queda', '$300.000'],
  ]) {
    await expect(summary.getByRole('term').filter({ hasText: new RegExp(`^${term}$`) }).locator('xpath=following-sibling::dd[1]')).toHaveText(amount);
  }

  // The entries by blocks, each with its subtotal; an empty block is not there.
  const offerings = page.getByRole('region', { name: 'Ofrendas', exact: true });
  await expect(offerings.getByTestId('block-head')).toContainText('2 ofrendas');
  await expect(offerings.getByTestId('block-head')).toContainText('$300.000');
  await expect(offerings.getByRole('listitem').filter({ hasText: 'Ofrenda olvidada' })).toContainText('Fecha anterior');
  await expect(offerings.getByRole('listitem').filter({ hasText: 'Ofrenda del culto' })).not.toContainText('Fecha anterior');
  await expect(page.getByRole('region', { name: 'Diezmos', exact: true })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Reparto' })).toHaveCount(0);
  // The totals by fund and the section of the tithe of tithes are gone.
  await expect(page.getByRole('region', { name: 'Totales por fondo' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Diezmo de diezmos' })).toHaveCount(0);

  // At the end, the control: what the book said and the money there was.
  const control = page.getByRole('region', { name: 'Control' });
  const cash = control.getByRole('group', { name: 'Efectivo' });
  await expect(cash).toContainText('Según el libro$300.000');
  await expect(cash).toContainText('Plata real$280.000');
  await expect(cash).toContainText('Falta $20.000');
  await expect(cash).toContainText('Nota: Falta un recibo del aseo');
  await expect(page.getByRole('main').getByRole('region').last()).toHaveAccessibleName('Control');
  await expectNoSidewaysScroll(page);
}

test('acta: the treasurer and the pastor read the minutes of a closed reconciliation', async ({ page, context }, testInfo) => {
  const tag = `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`;
  const church = registerChurch('Acta', 'Rosa Acta', tag);
  await signInAndAccept(page, church);
  await page.goto('/libro');
  await recordOffering(page, 'Ofrenda del culto', '250000');
  // Dated well before the fortnight: it comes in late.
  await recordOffering(page, 'Ofrenda olvidada', '50000', localDate(daysAgo(60)));

  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  await showPart(page, 'Plata real');
  const cash = page.getByRole('region', { name: 'Plata real' }).getByRole('group', { name: 'Efectivo' });
  await cash.getByLabel('Efectivo que tienen los pastores').pressSequentially('280000');
  await cash.getByLabel('Nota de la diferencia').fill('Falta un recibo del aseo');
  await cash.getByRole('button', { name: 'Guardar' }).click();
  await expect(cash.getByTestId('difference')).toHaveText('Falta $20.000');
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();

  const closed = page.getByRole('region', { name: 'Conciliaciones cerradas' });
  await closed.getByRole('link', { name: /Ver acta/ }).click();
  await expectMinutes(page, church.treasurer);
  await page.screenshot({ path: testInfo.outputPath('acta-tesorero.png'), fullPage: true });

  // The pastor joins and reads the same minutes from Actas, with nothing to change.
  const pastor = { email: church.email.replace('tesorero-', 'pastor-'), password: 'clave-del-pastor-1' };
  const { token } = await withService(church.email, (db, userId) => invitePastor(db, userId, { email: pastor.email }));
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    await acceptInvitation(db, token, { name: 'Pastor Inventado', password: pastor.password });
  } finally {
    await db.$disconnect();
  }
  await signOut(page);
  await context.clearCookies();
  await page.goto('/login');
  await page.getByLabel('Correo').fill(pastor.email);
  await page.getByLabel('Clave').fill(pastor.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: church.name })).toBeVisible();

  await goTo(page, 'Actas');
  await page.getByRole('link', { name: /Ver acta/ }).click();
  await expectMinutes(page, church.treasurer);
  // Nothing to change: the only button prints.
  await expect(page.getByRole('main').getByRole('button')).toHaveText(['Imprimir / guardar PDF']);
  await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('acta-pastor.png'), fullPage: true });
});

test('acta: «Acta anterior» and «Acta siguiente» move between the closed reconciliations', async ({ page }, testInfo) => {
  const church = registerChurch('Actas vecinas', 'Rosa Vecina', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  const instants = [daysAgo(45), daysAgo(15)];
  await withService(church.email, async (db, userId) => {
    for (const instant of instants) {
      const { id } = await openReconciliation(db, userId, instant);
      await closeReconciliation(db, userId, { reconciliationId: id, attendeeIds: [userId] });
    }
    // The open one is never a minutes to go to.
    await openReconciliation(db, userId);
  });
  const [older, newer] = instants.map((instant) => fortnightName(fortnightOf(localDate(instant))));
  const title = (fortnight: string) => page.getByRole('heading', { level: 1, name: new RegExp(`Acta · ${fortnight}`, 'i') });
  const others = page.getByRole('navigation', { name: 'Otras actas' });

  await signInAndAccept(page, church);
  await goTo(page, 'Conciliar');
  await page.getByRole('region', { name: 'Conciliaciones cerradas' }).getByRole('link', { name: /Ver acta/ }).first().click();

  // The last one: there is nothing after it.
  await expect(title(newer)).toBeVisible();
  await expect(others.getByRole('link', { name: 'No hay un acta siguiente' })).toBeDisabled();
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('acta-ultima.png') });

  await others.getByRole('link', { name: `Acta anterior: ${older}` }).click();
  await expect(title(older)).toBeVisible();
  await expect(others.getByRole('link', { name: 'No hay un acta anterior' })).toBeDisabled();
  await page.screenshot({ path: testInfo.outputPath('acta-primera.png') });

  await others.getByRole('link', { name: `Acta siguiente: ${newer}` }).click();
  await expect(title(newer)).toBeVisible();
});

test('anulado después: the minutes keep the entry, say it was reversed and lead to where', async ({ page }, testInfo) => {
  const church = registerChurch('Anulado después', 'Rosa Anula', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await page.goto('/libro');
  await recordOffering(page, 'Ofrenda repetida', '250000');

  const meet = (when: Date) =>
    withService(church.email, async (db, userId) => {
      const { id } = await openReconciliation(db, userId, when);
      await closeReconciliation(db, userId, { reconciliationId: id, attendeeIds: [userId] });
      return id;
    });
  const first = await meet(daysAgo(20));
  await withService(church.email, async (db, userId) => {
    const [offering] = (await getMinutes(db, userId, first))!.movements;
    await reverseEntry(db, userId, offering.id, { reason: 'Se registró dos veces' });
  });

  await page.goto(`/conciliacion/${first}`);
  const row = page.getByRole('region', { name: 'Ofrendas', exact: true }).getByRole('listitem').filter({ hasText: 'Ofrenda repetida' });
  const left = page
    .getByRole('region', { name: 'Resumen de la quincena' })
    .getByRole('term')
    .filter({ hasText: /^Queda$/ })
    .locator('xpath=following-sibling::dd[1]');
  await expect(row).toContainText('Anulado · pendiente de conciliar');
  await expect(row.getByRole('link')).toHaveCount(0);
  await expect(left).toHaveText('$250.000');

  const second = await meet(new Date());
  await page.reload();
  const link = row.getByRole('link', {
    name: `Anulado en la ${fortnightName(fortnightOf(localDate(new Date())))} · Ver acta`,
  });
  await expect(link).toBeVisible();
  await expect(row).toContainText('$250.000');
  await expect(left).toHaveText('$250.000');
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('acta-anulado.png'), fullPage: true });

  await link.click();
  await expect(page).toHaveURL(new RegExp(`/conciliacion/${second}$`));
  await expect(page.getByRole('region', { name: 'Anulaciones' })).toContainText('Se registró dos veces');
});

/** The amount of a line of the summary of the fortnight on screen. */
async function expectSummary(page: Page, lines: [string, string][]) {
  const summary = page.getByRole('region', { name: 'Resumen de la quincena' });
  for (const [term, amount] of lines) {
    await expect(summary.getByRole('term').filter({ hasText: new RegExp(`^${term}$`) }).locator('xpath=following-sibling::dd[1]')).toHaveText(amount);
  }
}

/** Every colour on the sheet is a gray: it prints in black and white. */
async function expectBlackAndWhite(page: Page) {
  const coloured = await page.evaluate(() =>
    [...document.querySelectorAll('html, body, article, article *')].flatMap((element) => {
      const style = getComputedStyle(element);
      const painted = [style.color, style.backgroundColor];
      if (parseFloat(style.borderTopWidth)) painted.push(style.borderTopColor);
      if (parseFloat(style.borderBottomWidth)) painted.push(style.borderBottomColor);
      return painted.filter((colour) => {
        const [red, green, blue, alpha] = colour.match(/[\d.]+/g)!.map(Number);
        return alpha !== 0 && !(colour.startsWith('rgb') && red === green && green === blue);
      });
    }),
  );
  expect(coloured).toEqual([]);
}

// The whole spec 175 from end to end.
test('acta completa: close with a distribution, read the minutes, print them and go to the one before', async ({ page }, testInfo) => {
  const church = registerChurch('Acta completa', 'Rosa Completa', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  await signInAndAccept(page, church);
  await addMember(page, 'Familia Ríos Prueba');

  // The meeting before took an offering and an expense of the same amount, so it left nothing.
  await page.goto('/libro');
  await recordOffering(page, 'Ofrenda anterior', '10000');
  await recordExpense(page, 'Recibo repetido', '10000');
  const before = daysAgo(20);
  await withService(church.email, async (db, userId) => {
    const { id } = await openReconciliation(db, userId, before);
    await closeReconciliation(db, userId, { reconciliationId: id, attendeeIds: [userId] });
    // The expense is reversed afterwards: this fortnight takes the reversal.
    const receipt = (await getMinutes(db, userId, id))!.movements.find((row) => row.concept === 'Recibo repetido')!;
    await reverseEntry(db, userId, receipt.id, { reason: 'Se registró dos veces' });
  });
  await page.reload();
  await recordExpense(page, 'Compra de bombillos', '30000');

  await goTo(page, 'Conciliar');
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  await countEnvelope(page.getByRole('region', { name: 'Sobres' }), 'Familia Ríos Prueba', '200000');
  await countOffering(page.getByRole('region', { name: 'Ofrendas en efectivo' }), '50000');
  // The distribution of the meeting: the 10 % of the tithes goes to the Diezmo de diezmos.
  await expect(page.getByRole('region', { name: 'Diezmo de diezmos' }).getByLabel('Monto a trasladar')).toHaveValue('20.000');
  await showPart(page, 'Plata real');
  const cash = page.getByRole('region', { name: 'Plata real' }).getByRole('group', { name: 'Efectivo' });
  await cash.getByLabel('Efectivo que tienen los pastores').pressSequentially('230000');
  await cash.getByRole('button', { name: 'Guardar' }).click();
  await expect(cash.getByTestId('difference')).toHaveText('Cuadra');
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(open).toHaveCount(0);
  await page.getByRole('region', { name: 'Conciliaciones cerradas' }).getByRole('link', { name: /Ver acta/ }).first().click();

  const [older, newer] = [before, new Date()].map((instant) => fortnightName(fortnightOf(localDate(instant))));
  const title = (fortnight: string) => page.getByRole('heading', { level: 1, name: new RegExp(`Acta · ${fortnight}`, 'i') });
  await expect(title(newer)).toBeVisible();
  await expectSummary(page, [
    ['Diezmos', '$200.000'],
    ['Ofrendas', '$50.000'],
    ['Total quincena', '$250.000'],
    ['Saldo anterior', '$0'],
    ['Total', '$250.000'],
    ['Repartido', '−$20.000'],
    ['Queda', '$230.000'],
  ]);
  const block = (name: string) => page.getByRole('region', { name, exact: true });
  await expect(block('Diezmos').getByRole('listitem')).toContainText(['Familia Ríos Prueba']);
  await expect(block('Diezmos').getByTestId('block-head')).toContainText('$200.000');
  await expect(block('Ofrendas').getByTestId('block-head')).toContainText('$50.000');
  // The foot of the distribution is the General fund when closing: the loose expense already left it (issue 165).
  const left = block('Reparto').getByRole('group', { name: 'Lo que queda' });
  await expect(left).toContainText('Disponible$230.000');
  await expect(left).toContainText('Total repartido$20.000');
  await expect(left).toContainText('Queda$210.000');
  await expect(left).toContainText('Queda en Efectivo$210.000');
  await expect(block('Otros gastos').getByRole('listitem')).toContainText(['Compra de bombillos']);
  await expect(block('Anulaciones')).toContainText('Anula «Recibo repetido» (Se registró dos veces)');
  await expect(block('Control').getByRole('group', { name: 'Efectivo', exact: true })).toContainText('Cuadra');

  // The treasurer uses the dark theme: the app keeps it in this device.
  await page.evaluate(() => localStorage.setItem('theme', 'dark'));
  await page.reload();
  const root = page.locator('html');
  await expect(root).toHaveClass(/\bdark\b/);
  await expect(root).toHaveCSS('color-scheme', 'dark');

  // The button opens the printing of the browser.
  const print = page.getByRole('button', { name: 'Imprimir / guardar PDF' });
  await expect(print).toBeVisible();
  await expectContentToFit(print);
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('acta-completa.png'), fullPage: true });
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printed = 'yes';
    };
  });
  await print.click();
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes');

  // The sheet is only on paper: no menu, no buttons and in black and white, whatever the theme.
  const sheet = page.getByRole('article', { name: 'Hoja de impresión' });
  await expect(sheet).toBeHidden();
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  await expect(sheet).toBeVisible();
  // With «background graphics» on, a dark color scheme paints the margins of the paper black (issue #212).
  await expect(root).toHaveClass(/\bdark\b/);
  await expect(root).toHaveCSS('color-scheme', 'light');
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page.getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('link')).toHaveCount(0);
  await expect(page.getByRole('main')).toHaveCount(0);
  await expect(sheet.locator('header')).toContainText(church.name);
  for (const name of ['Resumen de la quincena', 'Presentes', 'Diezmos', 'Ofrendas', 'Reparto', 'Otros gastos', 'Anulaciones', 'Control']) {
    await expect(sheet.getByRole('region', { name, exact: true })).toBeVisible();
  }
  await expect(sheet.getByRole('region', { name: 'Diezmos', exact: true })).toContainText('Familia Ríos Prueba');
  await expect(sheet.getByRole('region', { name: 'Anulaciones', exact: true })).toContainText('Anula «Recibo repetido» (Se registró dos veces)');
  await expect(sheet.getByRole('region', { name: 'Firmas' }).getByRole('listitem')).toHaveCount(3);
  await expect(sheet.locator('footer')).toContainText('Documento interno de la iglesia: contiene datos personales.');
  await expectBlackAndWhite(page);
  await page.screenshot({ path: testInfo.outputPath('acta-impresa.png'), fullPage: true });
  await page.pdf({ path: testInfo.outputPath('acta-impresa.pdf'), preferCSSPageSize: true });
  await page.emulateMedia({ media: null, colorScheme: null });

  // And from there to the minutes before.
  await page.getByRole('navigation', { name: 'Otras actas' }).getByRole('link', { name: `Acta anterior: ${older}` }).click();
  await expect(title(older)).toBeVisible();
  await expect(print).toBeVisible();
  // It keeps the expense that was reversed later, says where and leads there; on paper, without the link.
  const reversed = `Anulado en la ${newer}`;
  const link = block('Otros gastos').getByRole('listitem').filter({ hasText: 'Recibo repetido' }).getByRole('link', { name: `${reversed} · Ver acta` });
  await expect(link).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(sheet.getByRole('region', { name: 'Otros gastos', exact: true }).getByRole('row').filter({ hasText: 'Recibo repetido' })).toContainText(
    `(${reversed})`,
  );
  await expect(page.getByRole('link')).toHaveCount(0);
  await page.emulateMedia({ media: null });

  await link.click();
  await expect(title(newer)).toBeVisible();
});

test('quincena saltada: the treasurer is told which fortnight was left without a reconciliation', async ({ page }, testInfo) => {
  const church = registerChurch('Quincena saltada', 'Rosa Saltada', `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`);
  const then = daysAgo(60);
  await withService(church.email, async (db, userId) => {
    const { id } = await openReconciliation(db, userId, then);
    await closeReconciliation(db, userId, { reconciliationId: id, attendeeIds: [userId] });
  });
  const warning = skippedFortnightWarning(
    skippedFortnights([{ status: 'CLOSED', fortnight: fortnightOf(localDate(then)) }], localDate(new Date())),
  )!;

  await signInAndAccept(page, church);
  await goTo(page, 'Conciliar');
  await expect(page.getByText(warning)).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath('quincena-saltada.png'), fullPage: true });

  // It only warns: the meeting opens, and the warning stays until it closes.
  await page.getByRole('button', { name: 'Abrir conciliación' }).click();
  const open = page.getByRole('region', { name: /conciliación abierta/i });
  await expect(open).toBeVisible();
  await expect(page.getByText(warning)).toBeVisible();
  await open.getByRole('checkbox', { name: church.treasurer }).check();
  await open.getByRole('button', { name: 'Cerrar conciliación' }).click();
  await page.getByRole('alertdialog', { name: 'Cerrar conciliación' }).getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(open).toHaveCount(0);
  await expect(page.getByText(warning)).toHaveCount(0);
});
