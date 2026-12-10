import { expect, test, type Locator, type Page } from '@playwright/test';
import { createDb } from '../src/server/db';
import {
  acceptInvitation,
  closeReconciliation,
  createLineItem,
  createMember,
  invitePastor,
  listFunds,
  listMinistries,
  listMoneyAccounts,
  openReconciliation,
  recordExpense,
  recordIncome,
} from '../src/server/treasury';
import { expectNoSidewaysScroll } from './layout';
import { entryLine, isPhone, openRecord, pickFund, save } from './ledger-page';
import { signOut } from './navigation';
import { registerChurch, signInAndAccept } from './own-church';

const PASTOR_PASSWORD = 'clave-del-pastor-1';

/** A tithe already reconciled (closing also moves its 10 %), then a pending offering and a pending expense; and a pastor. */
async function seed(email: string, pastorEmail: string) {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id: userId } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    const funds = await listFunds(db, userId);
    const fund = (kind: string) => funds.find((candidate) => candidate.kind === kind)!.id;
    const ministry = (await listMinistries(db, userId, { activeOnly: true }))[0];
    const lineItem = await createLineItem(db, userId, { name: 'Aseo' });
    const member = await createMember(db, userId, { name: 'Familia Inventada', type: 'FAMILY' });
    const accounts = await listMoneyAccounts(db, userId);
    const account = (name: string) => accounts.find((candidate) => candidate.name === name)!.id;

    await recordIncome(db, userId, {
      date: '2026-12-04',
      concept: 'Diezmo de prueba',
      amount: '100.000',
      fundId: fund('GENERAL'),
      incomeClass: 'TITHE',
      accountId: account('Nequi del tesorero'),
      memberId: member.id,
    });
    const { id: reconciliationId } = await openReconciliation(db, userId);
    await closeReconciliation(db, userId, { reconciliationId, attendeeIds: [userId] });

    await recordIncome(db, userId, {
      date: '2026-12-05',
      concept: 'Ofrenda de prueba',
      amount: '50.000',
      fundId: fund('GENERAL'),
      incomeClass: 'OFFERING',
      accountId: account('Efectivo'),
    });
    await recordExpense(db, userId, {
      date: '2026-12-06',
      concept: 'Escobas de prueba',
      amount: '20.000',
      fundId: fund('GENERAL'),
      accountId: account('Efectivo'),
      ministryId: ministry.id,
      lineItemId: lineItem.id,
      relatedParty: false,
    });

    const { token } = await invitePastor(db, userId, { email: pastorEmail });
    await acceptInvitation(db, token, { name: 'Pastor Inventado', password: PASTOR_PASSWORD });
    return { ministry: ministry.name };
  } finally {
    await db.$disconnect();
  }
}

type Name = 'Fondo' | 'Ministerio' | 'Rubro' | 'Cuenta' | 'Miembro' | 'Estado';

/**
 * Picks filters the way the user does: in the pills above the table on a
 * laptop, in the panel behind "Filtrar el libro" on a phone.
 */
async function filterBy(page: Page, values: Partial<Record<Name, string>>) {
  let place: Locator = page.getByRole('group', { name: 'Filtros del libro' });
  if (isPhone(page)) {
    await page.getByRole('button', { name: /^Filtrar el libro/ }).click();
    place = page.getByRole('dialog', { name: 'Filtrar el libro' });
  }
  for (const [name, value] of Object.entries(values)) {
    await place.getByLabel(name, { exact: true }).selectOption({ label: value });
  }
  if (isPhone(page)) {
    await expectNoSidewaysScroll(page);
    await place.getByRole('button', { name: /^Ver / }).click();
    await expect(place).toHaveCount(0);
  }
}

const CONCEPTS = ['Diezmo de prueba', 'Ofrenda de prueba', 'Escobas de prueba'];

/** Exactly these lines of the book are on the screen. */
async function expectLines(page: Page, shown: string[]) {
  for (const concept of CONCEPTS) {
    await expect(entryLine(page, concept)).toHaveCount(shown.includes(concept) ? 1 : 0);
  }
}

const clear = (page: Page) => page.getByRole('button', { name: 'Quitar filtros' }).click();

async function filterTheBook(page: Page, ministry: string, total: number) {
  await expectLines(page, CONCEPTS);

  await filterBy(page, { Estado: 'Conciliados' });
  await expectLines(page, ['Diezmo de prueba']);
  await expect(page).toHaveURL(/\/libro\?estado=conciliado$/);
  await clear(page);
  await expectLines(page, CONCEPTS);
  await expect(page).toHaveURL(/\/libro$/);

  await filterBy(page, { Miembro: 'Familia Inventada', Cuenta: 'Nequi del tesorero' });
  await expectLines(page, ['Diezmo de prueba']);
  await clear(page);

  // Combined: each one narrows what the others left.
  await filterBy(page, { Fondo: 'General', Cuenta: 'Efectivo', Estado: 'Pendientes' });
  await expectLines(page, ['Ofrenda de prueba', 'Escobas de prueba']);
  await filterBy(page, { Ministerio: ministry, Rubro: 'Aseo' });
  await expectLines(page, ['Escobas de prueba']);
  await expect(page.getByText(`1 de ${total} movimientos`)).toBeVisible();
  // The line keeps the balance of the whole book: 100.000 + 50.000 − 20.000.
  await expect(entryLine(page, 'Escobas de prueba')).toContainText('$130.000');
  await expectNoSidewaysScroll(page);

  // The filters are in the address: reloading keeps them.
  await page.reload();
  await expectLines(page, ['Escobas de prueba']);
  await expect(page.getByText(`1 de ${total} movimientos`)).toBeVisible();
}

test('filtros del libro: the treasurer and the pastor combine them, and the address keeps them', async ({ page, context }, testInfo) => {
  // Two users filter the same book, with a record in between.
  test.slow();
  const tag = `${testInfo.project.name} ${testInfo.retry} ${Date.now()}`;
  const church = registerChurch('Filtros', 'Rosa Filtros', tag);
  const pastorEmail = church.email.replace('tesorero-', 'pastor-');
  await signInAndAccept(page, church);
  const { ministry } = await seed(church.email, pastorEmail);

  await page.goto('/libro');
  // On a phone the balances take only their own height, as in the Design, so the list stays near.
  if (isPhone(page)) {
    const funds = await page.getByRole('region', { name: 'Saldos por fondo' }).boundingBox();
    expect(funds!.height).toBeLessThan(250);
  }
  await filterTheBook(page, ministry, 4);
  await page.screenshot({ path: testInfo.outputPath('filtros-tesorero.png'), fullPage: true });
  const shared = page.url();

  // Nothing passes: it says so and offers the way back.
  await filterBy(page, { Estado: 'Conciliados' });
  await expectLines(page, []);
  await expect(page.getByText('Ningún movimiento coincide con los filtros.').filter({ visible: true })).toBeVisible();
  await clear(page);

  // Recording while filtered loads the book again and keeps the filter. Everything is in the fund
  // General now (issue 162), so the pending ones are what narrows the book.
  await filterBy(page, { Estado: 'Pendientes' });
  const form = await openRecord(page, 'Ingreso');
  await form.getByLabel('Monto').pressSequentially('10000');
  await pickFund(form, 'Ofrenda');
  await form.getByLabel('Concepto').fill('Ofrenda nueva');
  await save(form, 'Ingreso');
  await expect(entryLine(page, 'Ofrenda nueva')).toBeVisible();
  await expect(page.getByText('3 de 5 movimientos')).toBeVisible();
  await expect(page).toHaveURL(/\?estado=pendiente/);

  // The pastor opens the link the treasurer shared, and filters too.
  await signOut(page);
  await context.clearCookies();
  await page.goto('/login');
  await page.getByLabel('Correo').fill(pastorEmail);
  await page.getByLabel('Clave').fill(PASTOR_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: church.name })).toBeVisible();

  await page.goto(shared);
  await expectLines(page, ['Escobas de prueba']);
  await clear(page);
  await filterTheBook(page, ministry, 5);
  await page.screenshot({ path: testInfo.outputPath('filtros-pastor.png'), fullPage: true });
});
