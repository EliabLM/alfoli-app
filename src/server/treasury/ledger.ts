import { randomUUID } from 'node:crypto';
import { deactivatedRejection, type BookChange } from '@/domain/fund-ledger';
import { titheTotals, type TitheTotals } from '@/domain/tithe-of-tithes';
import {
  generalFund,
  isCashOffering,
  ledger,
  planAccountTransfer,
  planDelete,
  planEdit,
  planExpense,
  planIncome,
  planReversal,
  type AccountTransferInput,
  type Entry,
  type ExpenseInput,
  type IncomeInput,
  type Ledger,
  type LedgerRow,
  type PlannedEntry,
  type ReversibleType,
} from '@/domain/ledger';
import { ledgerPage, type LedgerPage, type LedgerPageRequest } from '@/domain/ledger-page';
import { centsFromDecimal, decimalFromCents } from '@/domain/money';
import { ledgerCopyPart, type LedgerCopy } from '@/domain/saved-copy';
import { localDate } from '@/domain/time';
import { cashAccount, type MoneyAccount } from '@/domain/accounts';
import { accountWarnings, overdrawnAccounts, type Warning } from '@/domain/warnings';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { loadAccounts, shareAccounts, withBalances, type AccountWithBalance } from './accounts';
import { asTreasurer, inChurchOf, orTaken, orThrow, TreasuryError, type Recorded, type WriteContext } from './context';
import { loadEntryCatalogs } from './catalogs';
import { loadFunds, lockSetAsideFunds } from './funds';
import { loadMembers } from './members';
import { claimSubmission, savedBefore, type Submitted } from './submissions';

const ENTRY_FIELDS = {
  id: true,
  type: true,
  date: true,
  concept: true,
  amount: true,
  fundId: true,
  incomeClass: true,
  accountId: true,
  toFundId: true,
  toAccountId: true,
  memberId: true,
  anonymous: true,
  ministryId: true,
  lineItemId: true,
  relatedParty: true,
  recordedAt: true,
  reconciliationId: true,
  reversesId: true,
  reversalReason: true,
  distributionLineId: true,
  reverses: { select: { type: true } },
} as const;

const dateOnly = (date: Date) => date.toISOString().slice(0, 10);

type EntryRow = {
  id: string;
  type: Entry['type'];
  date: Date;
  concept: string;
  amount: { toFixed(digits: number): string };
  fundId: string;
  incomeClass: Entry['incomeClass'];
  accountId: string;
  toFundId: string | null;
  toAccountId: string | null;
  memberId: string | null;
  anonymous: boolean;
  ministryId: string | null;
  lineItemId: string | null;
  relatedParty: boolean;
  recordedAt: Date;
  reconciliationId: string | null;
  reversesId: string | null;
  reversalReason: string | null;
  distributionLineId: string | null;
  reverses: { type: Entry['type'] } | null;
};

function toEntry({ reverses, ...row }: EntryRow): Entry {
  return {
    ...row,
    date: dateOnly(row.date),
    amount: centsFromDecimal(row.amount.toFixed(2)),
    reversedType: (reverses?.type as ReversibleType | undefined) ?? null,
  };
}

export async function loadEntries(tx: Tx): Promise<Entry[]> {
  return (await tx.entry.findMany({ select: ENTRY_FIELDS })).map(toEntry);
}

export function entrySnapshot({
  type,
  date,
  concept,
  amount,
  fundId,
  incomeClass,
  accountId,
  toFundId,
  toAccountId,
  memberId,
  anonymous,
  ministryId,
  lineItemId,
  relatedParty,
  reversesId,
  reversalReason,
}: PlannedEntry) {
  const kind = incomeClass ? { incomeClass } : {};
  const base = { type, date, concept, amount: decimalFromCents(amount), fundId };
  switch (type) {
    case 'EXPENSE':
      return { ...base, accountId, memberId, ministryId, lineItemId, relatedParty };
    case 'FUND_TRANSFER':
      return { ...base, toFundId, accountId };
    case 'ACCOUNT_TRANSFER':
      return { ...base, accountId, toAccountId };
    case 'INCOME':
      return { ...base, ...kind, accountId, memberId, ...(anonymous && { anonymous }) };
    case 'OPENING_BALANCE':
      return { ...base, accountId };
    case 'REVERSAL':
      return { ...base, ...kind, accountId, ...(toAccountId && { toAccountId }), reversesId, reversalReason };
  }
}

async function findEntry(tx: Tx, entryId: string): Promise<Entry> {
  const row = UUID.test(entryId) ? await tx.entry.findUnique({ where: { id: entryId }, select: ENTRY_FIELDS }) : null;
  if (!row) throw new TreasuryError(['El movimiento no existe.']);
  return toEntry(row);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function insertEntry({ tx, churchId }: WriteContext, userId: string, planned: PlannedEntry, id: string = randomUUID()): Promise<Entry> {
  const row = await tx.entry.create({
    data: {
      id,
      churchId,
      type: planned.type,
      date: new Date(`${planned.date}T00:00:00Z`),
      concept: planned.concept,
      amount: decimalFromCents(planned.amount),
      fundId: planned.fundId,
      incomeClass: planned.incomeClass ?? null,
      toFundId: planned.toFundId,
      accountId: planned.accountId,
      toAccountId: planned.toAccountId,
      memberId: planned.memberId,
      anonymous: planned.anonymous,
      ministryId: planned.ministryId,
      lineItemId: planned.lineItemId,
      relatedParty: planned.relatedParty,
      reversesId: planned.reversesId,
      reversalReason: planned.reversalReason,
      distributionLineId: planned.distributionLineId,
      recordedBy: userId,
    },
    select: ENTRY_FIELDS,
  });
  return toEntry(row);
}

export async function saveEntry(context: WriteContext, userId: string, planned: PlannedEntry, id?: string): Promise<Entry> {
  const entry = await insertEntry(context, userId, planned, id);
  await context.log({ action: 'entry.created', entity: 'Entry', entityId: entry.id, after: entrySnapshot(entry) });
  return entry;
}

async function recordOnce<T extends Entry>(
  context: WriteContext,
  kind: string,
  input: Submitted,
  record: (entryId: string) => Promise<T>,
  replay: (saved: Entry, others: Entry[]) => Promise<T> | T,
): Promise<T> {
  const claim = await claimSubmission(context, kind, input);
  if (!claim.repeated) return record(claim.entryId);
  const entries = await loadEntries(context.tx);
  const saved = savedBefore(claim, entries.find((entry) => entry.id === claim.entryId));
  return replay(
    saved,
    entries.filter((entry) => entry !== saved),
  );
}

type BookFigures = { overdrawnAccounts: string[]; accounts: MoneyAccount[]; titheTotals: TitheTotals };

export type GeneralLedger = { funds: Awaited<ReturnType<typeof loadFunds>>; accounts: MoneyAccount[]; entries: Entry[]; book: Ledger; fundId: string | undefined };

export async function loadGeneralLedger(tx: Tx): Promise<GeneralLedger> {
  const funds = await loadFunds(tx);
  const accounts = await loadAccounts(tx);
  const entries = await loadEntries(tx);
  const fundId = generalFund(funds)?.id;
  const book = ledger(funds, entries, {
    ...(await loadEntryCatalogs(tx)),
    members: await loadMembers(tx),
    accounts,
    fundId,
  });
  return { funds, accounts, entries, book, fundId };
}

async function loadBook(tx: Tx): Promise<{ entries: Entry[]; book: Ledger; figures: BookFigures }> {
  const { funds, accounts, entries, book } = await loadGeneralLedger(tx);
  const lastClosed = await tx.reconciliation.findFirst({
    where: { status: 'CLOSED' },
    orderBy: [{ closedAt: 'desc' }, { openedAt: 'desc' }],
    select: { title: true, opening: true },
  });
  return {
    entries,
    book,
    figures: {
      overdrawnAccounts: overdrawnAccounts(funds, accounts, entries),
      accounts,
      titheTotals: titheTotals(
        funds,
        entries,
        lastClosed,
        accounts,
      ),
    },
  };
}

export function getLedger(db: Db, userId: string): Promise<Ledger & BookFigures> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const { book, figures } = await loadBook(tx);
    return { ...book, ...figures };
  });
}

export type BookPage = LedgerPage & BookFigures & { revision: number; copy?: LedgerCopy };

export function getLedgerPage(db: Db, userId: string, request: LedgerPageRequest & { copy?: boolean } = {}): Promise<BookPage> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const revision = await tx.auditLog.count();
    const { entries, book, figures } = await loadBook(tx);
    const page = ledgerPage(book, entries, figures.accounts, request);
    const shown = page.saved ? [...page.page.rows, page.saved.row] : page.page.rows;
    return { ...page, ...figures, revision, ...(request.copy && { copy: ledgerCopyPart(book, entries, shown, revision) }) };
  });
}

export function getEntryRow(db: Db, userId: string, entryId: string): Promise<LedgerRow | null> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const book = ledger(await loadFunds(tx), await loadEntries(tx), {
      ...(await loadEntryCatalogs(tx)),
      members: await loadMembers(tx),
      accounts: await loadAccounts(tx),
    });
    return book.rows.find((row) => row.id === entryId) ?? null;
  });
}

export function getEntry(db: Db, userId: string, entryId: string): Promise<Entry | null> {
  return inChurchOf(db, userId, async ({ tx }) => {
    if (!UUID.test(entryId)) return null;
    const row = await tx.entry.findUnique({ where: { id: entryId }, select: ENTRY_FIELDS });
    return row ? toEntry(row) : null;
  });
}

export type { AccountWithBalance };

export function listMoneyAccounts(db: Db, userId: string, options: { withoutEntryId?: string } = {}): Promise<AccountWithBalance[]> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const accounts = await loadAccounts(tx);
    const entries = (await loadEntries(tx)).filter((entry) => entry.id !== options.withoutEntryId);
    return withBalances(accounts, entries, await loadFunds(tx));
  });
}

async function loadMovementCatalogs(tx: Tx) {
  return { funds: await loadFunds(tx), accounts: await loadAccounts(tx) };
}

export function recordIncome(db: Db, userId: string, input: IncomeInput & Submitted, recorded: Recorded = {}): Promise<Entry> {
  return asTreasurer(
    db,
    userId,
    (context) =>
      recordOnce(
        context,
        'income',
        input,
        async (entryId) => {
          await shareAccounts(context.tx, [input.accountId]);
          const catalogs = await loadMovementCatalogs(context.tx);
          const { entry } = orThrow(planIncome({ ...catalogs, members: await loadMembers(context.tx) }, input));
          return saveEntry(context, userId, entry, entryId);
        },
        (saved) => saved,
      ),
    recorded,
  );
}

async function withAccountWarnings(tx: Tx, saved: Entry, others: Entry[]): Promise<Entry & { warnings: Warning[] }> {
  return { ...saved, warnings: accountWarnings({ ...(await loadMovementCatalogs(tx)), entries: others }, saved) };
}

export function recordExpense(
  db: Db,
  userId: string,
  input: ExpenseInput & Submitted,
  recorded: Recorded = {},
): Promise<Entry & { warnings: Warning[] }> {
  return asTreasurer(
    db,
    userId,
    (context) =>
    recordOnce(
      context,
      'expense',
      input,
      async (entryId) => {
        await shareAccounts(context.tx, [input.accountId]);
        const { funds, accounts } = await loadMovementCatalogs(context.tx);
        const catalogs = await loadEntryCatalogs(context.tx);
        const { entry } = orThrow(planExpense({ funds, accounts, ...catalogs }, input));
        const warnings = accountWarnings({ funds, accounts, entries: await loadEntries(context.tx) }, entry);
        return { ...(await saveEntry(context, userId, entry, entryId)), warnings };
      },
      (saved, others) => withAccountWarnings(context.tx, saved, others),
    ),
    recorded,
  );
}

export function recordAccountTransfer(
  db: Db,
  userId: string,
  input: AccountTransferInput & Submitted,
  recorded: Recorded = {},
): Promise<Entry & { warnings: Warning[] }> {
  return asTreasurer(
    db,
    userId,
    (context) =>
    recordOnce(
      context,
      'accountTransfer',
      input,
      async (entryId) => {
        await shareAccounts(context.tx, [input.fromAccountId, input.toAccountId]);
        const catalogs = await loadMovementCatalogs(context.tx);
        const { entry } = orThrow(planAccountTransfer(catalogs, input));
        const warnings = accountWarnings({ ...catalogs, entries: await loadEntries(context.tx) }, entry);
        return { ...(await saveEntry(context, userId, entry, entryId)), warnings };
      },
      (saved, others) => withAccountWarnings(context.tx, saved, others),
    ),
    recorded,
  );
}

async function holdForChange(tx: Tx, ...changed: (Pick<Entry, 'fundId' | 'toFundId' | 'accountId' | 'toAccountId'> | ExpenseInput)[]) {
  await lockSetAsideFunds(tx, changed.flatMap((one) => [one.fundId, 'toFundId' in one ? one.toFundId : null]));
  await shareAccounts(
    tx,
    changed.flatMap((one) => [one.accountId, 'toAccountId' in one ? one.toAccountId : null]),
  );
}

async function keepDeactivated(tx: Tx, change: BookChange): Promise<void> {
  const refused = deactivatedRejection(await loadMovementCatalogs(tx), change);
  if (refused) throw new TreasuryError(refused.errors);
}

function marksToDrop(entry: PlannedEntry, accounts: readonly MoneyAccount[]) {
  return {
    ...(isCashOffering(entry, accounts) ? {} : { looseCashOfId: null }),
    ...(entry.accountId === cashAccount(accounts)?.id ? { countedTransferOfId: null } : {}),
  };
}

export function editEntry(db: Db, userId: string, entryId: string, input: ExpenseInput): Promise<Entry & { warnings: Warning[] }> {
  return asTreasurer(db, userId, async ({ tx, log }) => {
    const current = await findEntry(tx, entryId);
    await holdForChange(tx, current, input);
    const { funds, accounts } = await loadMovementCatalogs(tx);
    const catalogs = await loadEntryCatalogs(tx);
    const { entry } = orThrow(planEdit({ funds, accounts, members: await loadMembers(tx), ...catalogs }, current, input));
    await keepDeactivated(tx, { before: current, after: entry });
    const others = (await loadEntries(tx)).filter((other) => other.id !== entryId);
    const warnings = accountWarnings({ funds, accounts, entries: others }, entry);
    const row = await tx.entry.update({
      where: { id: entryId },
      data: {
        date: new Date(`${entry.date}T00:00:00Z`),
        concept: entry.concept,
        amount: decimalFromCents(entry.amount),
        fundId: entry.fundId,
        incomeClass: entry.incomeClass ?? null,
        accountId: entry.accountId,
        memberId: entry.memberId,
        anonymous: entry.anonymous ?? false,
        ministryId: entry.ministryId,
        lineItemId: entry.lineItemId,
        relatedParty: entry.relatedParty,
        ...marksToDrop(entry, accounts),
      },
      select: ENTRY_FIELDS,
    });
    await log({
      action: 'entry.updated',
      entity: 'Entry',
      entityId: entryId,
      before: entrySnapshot(current),
      after: { ...entrySnapshot(entry), ...(current.anonymous && !entry.anonymous && { anonymous: false }) },
    });
    return { ...toEntry(row), warnings };
  });
}

export function deleteEntry(db: Db, userId: string, entryId: string): Promise<void> {
  return asTreasurer(db, userId, async (context) => {
    const current = await findEntry(context.tx, entryId);
    orThrow(planDelete(current));
    await holdForChange(context.tx, current);
    await keepDeactivated(context.tx, { before: current });
    await removeEntry(context, current);
  });
}

async function removeEntry({ tx, log }: WriteContext, current: Entry): Promise<void> {
  await tx.entry.delete({ where: { id: current.id } });
  await log({ action: 'entry.deleted', entity: 'Entry', entityId: current.id, before: entrySnapshot(current) });
}

export function reverseEntry(
  db: Db,
  userId: string,
  entryId: string,
  input: { reason: string },
  now: Date = new Date(),
): Promise<Entry> {
  return asTreasurer(db, userId, async (context) => {
    const original = await findEntry(context.tx, entryId);
    await holdForChange(context.tx, original);
    const planned = orThrow(planReversal(await loadEntries(context.tx), original, { reason: input.reason, date: localDate(now) }));
    await keepDeactivated(context.tx, { after: planned.entry });
    const reversal = await orTaken('El movimiento ya está anulado.', () => insertEntry(context, userId, planned.entry));
    const { type, concept, amount, memberId } = original;
    const before = { type, concept, amount: decimalFromCents(amount), ...(memberId && { memberId }), voided: false };
    await context.log({
      action: 'entry.reversed',
      entity: 'Entry',
      entityId: original.id,
      before,
      after: { ...before, voided: true, reversalReason: planned.entry.reversalReason, reversalId: reversal.id },
    });
    return reversal;
  });
}
