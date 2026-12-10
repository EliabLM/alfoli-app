import { randomUUID } from 'node:crypto';
import { titheTotals, type TitheTotals } from '@/domain/tithe-of-tithes';
import {
  accountBalances,
  isCashOffering,
  ledger,
  planAccountTransfer,
  planDelete,
  planEdit,
  planExpense,
  planFundTransfer,
  planIncome,
  planReversal,
  type AccountTransferInput,
  type Entry,
  type ExpenseInput,
  type FundTransferInput,
  type IncomeInput,
  type Ledger,
  type NewEntry,
  type ReversibleType,
} from '@/domain/ledger';
import { centsFromDecimal, decimalFromCents, type Cents } from '@/domain/money';
import { localDate } from '@/domain/time';
import type { MoneyAccount } from '@/domain/accounts';
import { accountWarnings, expenseWarnings, overdrawnAccounts, restrictedOverdrawn, type Warning } from '@/domain/warnings';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { loadAccounts, loadChannelAccounts } from './accounts';
import { asTreasurer, inChurchOf, orTaken, orThrow, TreasuryError, type WriteContext } from './context';
import { loadEntryCatalogs } from './catalogs';
import { loadFunds } from './funds';
import { loadMembers } from './members';

// ---------------------------------------------------------------------------
// Ledger (Libro): entries and balances. Balances are added up by the domain
// on every read; the database keeps only the entries.
// ---------------------------------------------------------------------------

const ENTRY_FIELDS = {
  id: true,
  type: true,
  date: true,
  concept: true,
  amount: true,
  fundId: true,
  channel: true,
  accountId: true,
  toFundId: true,
  toChannel: true,
  toAccountId: true,
  memberId: true,
  anonymous: true,
  ministryId: true,
  lineItemId: true,
  relatedParty: true,
  recordedAt: true,
  reconciliationId: true,
  looseCashOfId: true,
  countedTransferOfId: true,
  reversesId: true,
  reversalReason: true,
  reverses: { select: { type: true } },
} as const;

/** A DATE column comes back as midnight UTC of that day. */
const dateOnly = (date: Date) => date.toISOString().slice(0, 10);

type EntryRow = {
  id: string;
  type: Entry['type'];
  date: Date;
  concept: string;
  amount: { toFixed(digits: number): string };
  fundId: string;
  channel: Entry['channel'];
  accountId: string;
  toFundId: string | null;
  toChannel: Entry['channel'] | null;
  toAccountId: string | null;
  memberId: string | null;
  anonymous: boolean;
  ministryId: string | null;
  lineItemId: string | null;
  relatedParty: boolean;
  recordedAt: Date;
  reconciliationId: string | null;
  looseCashOfId: string | null;
  countedTransferOfId: string | null;
  reversesId: string | null;
  reversalReason: string | null;
  reverses: { type: Entry['type'] } | null;
};

function toEntry({ reverses, ...row }: EntryRow): Entry {
  return {
    ...row,
    date: dateOnly(row.date),
    amount: centsFromDecimal(row.amount.toFixed(2)),
    // The database keeps a reversal from pointing to another reversal.
    reversedType: (reverses?.type as ReversibleType | undefined) ?? null,
  };
}

export async function loadEntries(tx: Tx): Promise<Entry[]> {
  return (await tx.entry.findMany({ select: ENTRY_FIELDS })).map(toEntry);
}

/**
 * What the audit log keeps of an entry: the amount as the database writes it,
 * the account and the member by id only. The log is append-only, so a name
 * saved there could never be removed. The opening balances still come by
 * channel, until the reconciliation goes by account (issue 159).
 */
export function entrySnapshot({
  type,
  date,
  concept,
  amount,
  fundId,
  channel,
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
}: NewEntry) {
  const base = { type, date, concept, amount: decimalFromCents(amount), fundId };
  switch (type) {
    case 'EXPENSE':
      return { ...base, accountId, memberId, ministryId, lineItemId, relatedParty };
    case 'FUND_TRANSFER':
      return { ...base, toFundId, accountId };
    case 'CHANNEL_TRANSFER':
      return { ...base, accountId, toAccountId };
    case 'INCOME':
      // The mark only where it is: the log of an identified tithe says nothing of it.
      return { ...base, accountId, memberId, ...(anonymous && { anonymous }) };
    case 'OPENING_BALANCE':
      return { ...base, channel };
    case 'REVERSAL':
      return { ...base, accountId, ...(toAccountId && { toAccountId }), reversesId, reversalReason };
  }
}

/** The pending entry to correct or delete; one of another church is not visible, so it does not exist. */
async function findEntry(tx: Tx, entryId: string): Promise<Entry> {
  // Not a UUID: the same answer as one that is not there.
  const row = UUID.test(entryId) ? await tx.entry.findUnique({ where: { id: entryId }, select: ENTRY_FIELDS }) : null;
  if (!row) throw new TreasuryError(['El movimiento no existe.']);
  return toEntry(row);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function insertEntry({ tx, churchId }: WriteContext, userId: string, planned: NewEntry): Promise<Entry> {
  // Only an opening balance comes without its account: it is still loaded by channel (issue 159).
  const byChannel = planned.accountId ? null : await loadChannelAccounts(tx);
  const row = await tx.entry.create({
    data: {
      id: randomUUID(),
      churchId,
      type: planned.type,
      date: new Date(`${planned.date}T00:00:00Z`),
      concept: planned.concept,
      amount: decimalFromCents(planned.amount),
      fundId: planned.fundId,
      channel: planned.channel,
      toFundId: planned.toFundId,
      toChannel: planned.toChannel,
      accountId: planned.accountId ?? byChannel![planned.channel],
      toAccountId: planned.toAccountId ?? (planned.toChannel && byChannel ? byChannel[planned.toChannel] : null),
      memberId: planned.memberId,
      anonymous: planned.anonymous,
      ministryId: planned.ministryId,
      lineItemId: planned.lineItemId,
      relatedParty: planned.relatedParty,
      looseCashOfId: planned.looseCashOfId,
      countedTransferOfId: planned.countedTransferOfId,
      reversesId: planned.reversesId,
      reversalReason: planned.reversalReason,
      recordedBy: userId,
    },
    select: ENTRY_FIELDS,
  });
  return toEntry(row);
}

export async function saveEntry(context: WriteContext, userId: string, planned: NewEntry): Promise<Entry> {
  const entry = await insertEntry(context, userId, planned);
  // The entry as saved: an opening balance gets its account there.
  await context.log({ action: 'entry.created', entity: 'Entry', entityId: entry.id, after: entrySnapshot(entry) });
  return entry;
}

/** The ledger of the user's church with its balances. Treasurer and pastors read it. */
export function getLedger(
  db: Db,
  userId: string,
): Promise<Ledger & { overdrawn: string[]; overdrawnAccounts: string[]; accounts: MoneyAccount[]; titheTotals: TitheTotals }> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const funds = await loadFunds(tx);
    const accounts = await loadAccounts(tx);
    const entries = await loadEntries(tx);
    const book = ledger(funds, entries, { ...(await loadEntryCatalogs(tx)), members: await loadMembers(tx), accounts });
    const lastClosed = await tx.reconciliation.findFirst({
      where: { status: 'CLOSED' },
      orderBy: [{ closedAt: 'desc' }, { openedAt: 'desc' }],
      select: { fortnight: true, opening: true },
    });
    return {
      ...book,
      // The restricted funds below zero: the page shows them in red.
      overdrawn: restrictedOverdrawn(funds, entries),
      // The accounts below zero: the book shows them in a red alert.
      overdrawnAccounts: overdrawnAccounts(accounts, entries),
      // Every account, deactivated ones too, for the filter of the book.
      accounts,
      // «Nuevo ingreso» shows them with the tithes fund, and they follow each reload of the book.
      titheTotals: titheTotals(
        funds,
        entries,
        // A DATE column comes back as midnight UTC of that day.
        lastClosed && { fortnight: lastClosed.fortnight.toISOString().slice(0, 10), opening: lastClosed.opening },
      ),
    };
  });
}

/** One entry of the user's church (null if there is none), to fill the edit form. */
export function getEntry(db: Db, userId: string, entryId: string): Promise<Entry | null> {
  return inChurchOf(db, userId, async ({ tx }) => {
    if (!UUID.test(entryId)) return null;
    const row = await tx.entry.findUnique({ where: { id: entryId }, select: ENTRY_FIELDS });
    return row ? toEntry(row) : null;
  });
}

export type AccountWithBalance = MoneyAccount & { balance: Cents };

/**
 * The accounts of the user's church with their balances, for the forms: the
 * selector shows them and warns before money leaves one that does not hold
 * it. The entry being corrected does not count, so its form warns as if it were new.
 */
export function listMoneyAccounts(db: Db, userId: string, options: { withoutEntryId?: string } = {}): Promise<AccountWithBalance[]> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const accounts = await loadAccounts(tx);
    const entries = (await loadEntries(tx)).filter((entry) => entry.id !== options.withoutEntryId);
    const balances = accountBalances(entries);
    return accounts.map((account) => ({ ...account, balance: balances.get(account.id) ?? 0n }));
  });
}

/** The funds and accounts an entry is checked against. */
async function loadMovementCatalogs(tx: Tx) {
  return { funds: await loadFunds(tx), accounts: await loadAccounts(tx) };
}

/** Records an income (story 22) in the account chosen: pending until a reconciliation takes it. */
export function recordIncome(db: Db, userId: string, input: IncomeInput): Promise<Entry> {
  return asTreasurer(db, userId, async (context) => {
    const catalogs = await loadMovementCatalogs(context.tx);
    const { entry } = orThrow(planIncome({ ...catalogs, members: await loadMembers(context.tx) }, input));
    return saveEntry(context, userId, entry);
  });
}

/**
 * Records an expense (story 26) with its ministry and, if any, its line item
 * and related-party mark (story 27). Pending until a reconciliation takes it.
 * It comes back with its warnings (stories 33 and 34): they inform the
 * treasurer and never refuse the expense.
 */
export function recordExpense(db: Db, userId: string, input: ExpenseInput): Promise<Entry & { warnings: Warning[] }> {
  return asTreasurer(db, userId, async (context) => {
    const { funds, accounts } = await loadMovementCatalogs(context.tx);
    const catalogs = await loadEntryCatalogs(context.tx);
    const { entry } = orThrow(planExpense({ funds, accounts, ...catalogs }, input));
    const entries = await loadEntries(context.tx);
    const warnings = [
      ...expenseWarnings({ funds, ministries: catalogs.ministries, entries }, entry),
      ...accountWarnings({ accounts, entries }, entry),
    ];
    return { ...(await saveEntry(context, userId, entry)), warnings };
  });
}

/**
 * Records a transfer between funds (story 28): one entry with the fund of
 * origin and the fund of destination, in the account where the money is,
 * neither income nor expense. Pending until a reconciliation takes it; a fund
 * left below zero is not a reason to refuse it.
 */
export function recordFundTransfer(db: Db, userId: string, input: FundTransferInput): Promise<Entry> {
  return asTreasurer(db, userId, async (context) => {
    const { entry } = orThrow(planFundTransfer(await loadMovementCatalogs(context.tx), input));
    return saveEntry(context, userId, entry);
  });
}

/**
 * Records a transfer between accounts (spec 155): one entry that moves money
 * of one fund from one account to another; the fund and the total do not
 * change. It comes back with the warning of an account left below zero, which
 * never refuses it.
 */
export function recordAccountTransfer(db: Db, userId: string, input: AccountTransferInput): Promise<Entry & { warnings: Warning[] }> {
  return asTreasurer(db, userId, async (context) => {
    const catalogs = await loadMovementCatalogs(context.tx);
    const { entry } = orThrow(planAccountTransfer(catalogs, input));
    const warnings = accountWarnings({ accounts: catalogs.accounts, entries: await loadEntries(context.tx) }, entry);
    return { ...(await saveEntry(context, userId, entry)), warnings };
  });
}

/**
 * Corrects a pending entry (story 35): the same rules as a new one, the type
 * stays. The audit log keeps how it was and how it is now. A reconciled entry
 * is refused: it is only reversed (story 36).
 */
export function editEntry(db: Db, userId: string, entryId: string, input: ExpenseInput): Promise<Entry & { warnings: Warning[] }> {
  return asTreasurer(db, userId, async ({ tx, log }) => {
    const current = await findEntry(tx, entryId);
    const { funds, accounts } = await loadMovementCatalogs(tx);
    const catalogs = await loadEntryCatalogs(tx);
    const { entry } = orThrow(planEdit({ funds, accounts, members: await loadMembers(tx), ...catalogs }, current, input));
    // The entry as it was does not count: the edited one takes its place in the book.
    const others = (await loadEntries(tx)).filter((other) => other.id !== entryId);
    const warnings = [
      ...expenseWarnings({ funds, ministries: catalogs.ministries, entries: others }, entry),
      ...accountWarnings({ accounts, entries: others }, entry),
    ];
    const row = await tx.entry.update({
      where: { id: entryId },
      data: {
        date: new Date(`${entry.date}T00:00:00Z`),
        concept: entry.concept,
        amount: decimalFromCents(entry.amount),
        fundId: entry.fundId,
        // The account and its channel together, while the channel lives (issue 161).
        accountId: entry.accountId,
        channel: entry.channel,
        memberId: entry.memberId,
        anonymous: entry.anonymous ?? false,
        ministryId: entry.ministryId,
        lineItemId: entry.lineItemId,
        relatedParty: entry.relatedParty,
        // Moved to another fund or account, it is no longer loose cash of the meeting.
        looseCashOfId: isCashOffering(funds, entry) ? current.looseCashOfId : null,
        // Likewise, only a transfer keeps saying that it was recorded in the count.
        countedTransferOfId: entry.channel === 'TRANSFER' ? current.countedTransferOfId : null,
      },
      select: ENTRY_FIELDS,
    });
    await log({
      action: 'entry.updated',
      entity: 'Entry',
      entityId: entryId,
      before: entrySnapshot(current),
      // Taking the mark away is a change the log says.
      after: { ...entrySnapshot(entry), ...(current.anonymous && !entry.anonymous && { anonymous: false }) },
    });
    return { ...toEntry(row), warnings };
  });
}

/** Deletes a pending entry (story 35); the audit log keeps what it was. A reconciled one is refused (story 36). */
export function deleteEntry(db: Db, userId: string, entryId: string): Promise<void> {
  return asTreasurer(db, userId, async (context) => {
    const current = await findEntry(context.tx, entryId);
    orThrow(planDelete(current));
    await removeEntry(context, current);
  });
}

/** Deletes a pending entry and writes the audit log. */
export async function removeEntry({ tx, log }: WriteContext, current: Entry): Promise<void> {
  await tx.entry.delete({ where: { id: current.id } });
  await log({ action: 'entry.deleted', entity: 'Entry', entityId: current.id, before: entrySnapshot(current) });
}

/**
 * Reverses a reconciled entry with a reason (stories 37 and 38): records its
 * inverse, dated today and pending until the next reconciliation takes it. The
 * original is not touched. The log says who reversed which entry and why.
 */
export function reverseEntry(
  db: Db,
  userId: string,
  entryId: string,
  input: { reason: string },
  now: Date = new Date(),
): Promise<Entry> {
  return asTreasurer(db, userId, async (context) => {
    const original = await findEntry(context.tx, entryId);
    const planned = orThrow(planReversal(await loadEntries(context.tx), original, { reason: input.reason, date: localDate(now) }));
    // Two requests at once: the unique index lets only one through.
    const reversal = await orTaken('El movimiento ya está anulado.', () => insertEntry(context, userId, planned.entry));
    const { type, concept, amount, memberId } = original;
    // The member by id, as in every snapshot: the log shows it next to the concept.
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
