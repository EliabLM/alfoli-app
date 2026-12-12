import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { createDb, type Db } from '../src/server/db';
import { getLedger, inChurchOf, listFunds, listMinistries, listMoneyAccounts, recordIncome } from '../src/server/treasury';
import { formatPesos } from '../src/domain/money';
import { expectNoSidewaysScroll } from './layout';
import { accountBalances, entryLine, isPhone, openRecord, pickFund, save } from './ledger-page';
import { registerChurch, signInAndAccept } from './own-church';

const TOTAL = 75;
const name = (index: number) => `Movimiento ${String(index).padStart(2, '0')}`;

async function withTreasurer<T>(email: string, fn: (db: Db, userId: string) => Promise<T>): Promise<T> {
  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const { id: userId } = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    return await fn(db, userId);
  } finally {
    await db.$disconnect();
  }
}

const seed = (email: string) =>
  withTreasurer(email, async (db, userId) => {
    const fundId = (await listFunds(db, userId)).find((fund) => fund.kind === 'GENERAL')!.id;
    const ministry = (await listMinistries(db, userId, { activeOnly: true }))[0];
    const accountId = (await listMoneyAccounts(db, userId)).find((account) => account.name === 'Efectivo')!.id;
    await inChurchOf(db, userId, ({ tx, churchId }) =>
      tx.entry.createMany({
        data: Array.from({ length: TOTAL }, (_, position) => {
          const index = position + 1;
          const common = { id: randomUUID(), churchId, date: new Date(Date.UTC(2026, 0, 3 + index * 3)), concept: name(index), amount: `${index}000.00`, fundId, accountId, recordedBy: userId };
          return index === 2
            ? { ...common, type: 'EXPENSE' as const, ministryId: ministry.id }
            : { ...common, type: 'INCOME' as const, incomeClass: 'OFFERING' as const };
        }),
      }),
    );
    return { ministry: ministry.name, fundId, accountId };
  });

const lines = (page: Page) => entryLine(page, 'Movimiento ');
const shownNames = async (page: Page) => (await lines(page).allTextContents()).map((text) => /Movimiento \d\d/.exec(text)![0]);
const newestFirst = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, index) => name(from - index));
const note = (page: Page, text: string) => page.getByText(text, { exact: true }).filter({ visible: true });
const more = (page: Page) => page.getByRole('button', { name: 'Cargar más' });

test('libro por páginas: opens with 30, loads more without repeating or skipping, and filters the whole history', async ({ page }, testInfo) => {
  test.slow();
  const church = registerChurch('Páginas', 'Rosa Páginas', `${testInfo.project.name} ${testInfo.retry}`);
  await signInAndAccept(page, church);
  const { ministry, fundId, accountId } = await seed(church.email);
  const balances = new Map(
    (await withTreasurer(church.email, getLedger)).rows.map((row) => [row.concept, formatPesos(row.balance)]),
  );

  await page.goto('/libro');
  await expect(lines(page)).toHaveCount(30);
  expect(await shownNames(page)).toEqual(newestFirst(75, 46));
  await expect(note(page, '30 de 75 movimientos')).toBeVisible();
  for (const index of [75, 60, 46]) await expect(entryLine(page, name(index))).toContainText(balances.get(name(index))!);
  const cash = (await accountBalances(page)).getByRole('button', { name: /Efectivo/ });
  const cashBalance = await cash.textContent();
  await expectNoSidewaysScroll(page);
  await more(page).scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('cargar-mas.png') });

  await more(page).click();
  await expect(lines(page)).toHaveCount(60);
  expect(await shownNames(page)).toEqual(newestFirst(75, 16));

  await withTreasurer(church.email, (db, userId) =>
    recordIncome(db, userId, { date: '2026-12-12', concept: 'Llegó de otra pestaña', amount: '5.000', fundId, incomeClass: 'OFFERING', accountId }),
  );
  await more(page).click();
  await expect(lines(page)).toHaveCount(75);
  expect(await shownNames(page)).toEqual(newestFirst(75, 1));
  await expect(entryLine(page, 'Llegó de otra pestaña')).toHaveCount(1);
  await expect(entryLine(page, name(1)).first()).toContainText(balances.get(name(1))!);
  await expect(note(page, '76 movimientos. No hay más.')).toBeVisible();
  await expect(more(page)).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('todo-cargado.png') });

  await page.goto('/libro');
  await expect(cash).not.toHaveText(cashBalance!);
  const updated = await cash.textContent();
  if (isPhone(page)) {
    await page.getByRole('button', { name: 'Filtrar', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Filtrar el libro' });
    await sheet.getByLabel('Ministerio').selectOption({ label: ministry });
    await sheet.getByRole('button', { name: 'Ver 1 movimiento' }).click();
    await expect(sheet).toHaveCount(0);
  } else {
    await page.getByRole('group', { name: 'Filtros del libro' }).getByRole('button', { name: 'Ministerio' }).click();
    await page.getByRole('dialog', { name: 'Ministerio' }).getByRole('button', { name: ministry, exact: true }).click();
  }
  await expect(lines(page)).toHaveCount(1);
  await expect(entryLine(page, name(2))).toContainText(balances.get(name(2))!);
  await expect(note(page, '1 de 1 movimiento')).toBeVisible();
  await expect(note(page, '1 movimiento con estos filtros.')).toBeVisible();
  await expect(cash).toHaveText(updated!);

  await page.reload();
  await expect(lines(page)).toHaveCount(1);
  await expect(entryLine(page, name(2))).toBeVisible();
  await page.getByRole('button', { name: 'Quitar filtros' }).click();
  await expect(lines(page)).toHaveCount(29);
  await expect(note(page, '30 de 76 movimientos')).toBeVisible();

  const form = await openRecord(page, 'Ingreso');
  await form.getByLabel('Monto').pressSequentially('3000');
  await pickFund(form, 'Ofrenda');
  await form.getByLabel('Fecha').fill('2026-02-01');
  await form.getByLabel('Concepto').fill('Ofrenda atrasada');
  await save(form, 'Ingreso');
  await expect(entryLine(page, 'Ofrenda atrasada')).toBeVisible();
});
