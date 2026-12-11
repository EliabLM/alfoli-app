import { randomUUID } from 'node:crypto';
import type { MoneyAccount } from '@/domain/accounts';
import { countedCashCheck, countSheet, planCountedCash, type CountedCash, type CountSheet } from '@/domain/count';
import {
  accountDifferences,
  closingDifferences,
  comparedFund,
  entriesAtClosing,
  neighbourReconciliations,
  pendingEntries,
  planClose,
  planOpen,
  planRealMoney,
  proposedIncomeDate,
  skippedFortnights,
  type AccountDifference,
  type ChurchPerson,
  type NotedMoney,
  type RealMoney,
  type Reconciliation,
} from '@/domain/reconciliation';
import { fortnightSummary, type FortnightSummary } from '@/domain/fortnight-summary';
import { isLateEntry, laterReversals, minutesSheet, minutesTotals, type LaterReversal, type MinutesRow, type MinutesSheet, type MinutesTotals } from '@/domain/minutes';
import { openingBalanceSheet, planOpenOpening, type OpeningSheet } from '@/domain/opening-balance';
import {
  planTitheAdjustment,
  planTitheTransfer,
  takenTithes,
  titheTotals,
  titheTransferSummary,
  type TitheTotals,
  type TitheTransfer,
} from '@/domain/tithe-of-tithes';
import { Prisma } from '@/generated/prisma/client';
import { availableAtClosing, distributionEntries } from '@/domain/distribution';
import { ledger, type Entry, type LedgerRow } from '@/domain/ledger';
import { centsFromDecimal, decimalFromCents } from '@/domain/money';
import type { Fund, Rejection } from '@/domain/funds';
import { localDate } from '@/domain/time';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { loadAccounts, withBalances, type AccountWithBalance } from './accounts';
import { asTreasurer, inChurchOf, orThrow, TreasuryError } from './context';
import { loadEntryCatalogs } from './catalogs';
import { distributionToClose, loadClosedLines, loadDistribution, type OpenDistribution } from './distribution';
import { loadFunds } from './funds';
import { loadEntries, saveEntry } from './ledger';
import { loadMembers } from './members';

// ---------------------------------------------------------------------------
// Reconciliations (Conciliación): the meeting with the pastors (ADR 0002).
// ---------------------------------------------------------------------------

const RECONCILIATION_FIELDS = {
  id: true,
  status: true,
  fortnight: true,
  meetingDate: true,
  openedAt: true,
  closedAt: true,
  opening: true,
  generalFundOnly: true,
} as const;

/** The real money of a reconciliation, one row per account noted. */
const REAL_MONEY_FIELDS = { accountId: true, amount: true, note: true } as const;

type RealMoneyRow = { accountId: string; amount: Prisma.Decimal; note: string | null };

const toRealMoney = ({ amount, note }: RealMoneyRow): RealMoney => ({ amount: centsFromDecimal(amount.toFixed(2)), note });

const notedMoney = (rows: readonly RealMoneyRow[]): NotedMoney =>
  Object.fromEntries(rows.map((row) => [row.accountId, toRealMoney(row)]));

/** An optional amount of the reconciliation, as its column keeps it. */
const toCents = (amount: Prisma.Decimal | null) => (amount ? centsFromDecimal(amount.toFixed(2)) : null);

type ReconciliationRow = {
  id: string;
  status: Reconciliation['status'];
  fortnight: Date;
  meetingDate: Date;
  openedAt: Date;
  closedAt: Date | null;
  opening: boolean;
  generalFundOnly: boolean;
};

/** A DATE column comes back as midnight UTC of that day. */
const dateOnly = (date: Date) => date.toISOString().slice(0, 10);
const dateColumn = (date: string) => new Date(`${date}T00:00:00Z`);

function toReconciliation(row: ReconciliationRow): Reconciliation {
  const { id, status, openedAt, closedAt, fortnight, meetingDate, opening, generalFundOnly } = row;
  return { id, status, openedAt, closedAt, opening, generalFundOnly, fortnight: dateOnly(fortnight), meetingDate: dateOnly(meetingDate) };
}

/** Every reconciliation of the user's church, open and closed. */
export async function loadReconciliations(tx: Tx): Promise<Reconciliation[]> {
  return (await tx.reconciliation.findMany({ select: RECONCILIATION_FIELDS })).map(toReconciliation);
}

const byName = (a: ChurchPerson, b: ChurchPerson) => a.name.localeCompare(b.name, 'es');

/** Everyone with an account in the church (treasurer and pastors), who can be marked present. */
async function loadPeople(tx: Tx): Promise<ChurchPerson[]> {
  const memberships = await tx.membership.findMany({ select: { userId: true, role: true, user: { select: { name: true } } } });
  return memberships.map(({ userId, role, user }) => ({ userId, role, name: user.name })).sort(byName);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The reconciliation of the user's church, locked until the transaction ends:
 * whoever else wants to close it or count into it waits and then sees how it
 * was left. One of another church is not visible: the same answer as none.
 */
export async function lockReconciliation(tx: Tx, reconciliationId: string): Promise<Reconciliation | null> {
  if (!UUID.test(reconciliationId)) return null;
  await tx.$executeRaw`SELECT 1 FROM reconciliations WHERE id = ${reconciliationId}::uuid FOR UPDATE`;
  const row = await tx.reconciliation.findUnique({ where: { id: reconciliationId }, select: RECONCILIATION_FIELDS });
  return row ? toReconciliation(row) : null;
}

export type ClosedReconciliation = Reconciliation & {
  attendees: ChurchPerson[];
  entryCount: number;
  /** Each account against the book as it was at the closing (story 48). */
  differences: AccountDifference[];
  /** What was moved to the Diezmo de diezmos; null in one closed before the app did it. */
  titheTransfer: bigint | null;
};

export type Reconciliations = {
  /** The one being held, if any, with the pending entries it will take when it closes, its count, differences and transfer. */
  open:
    | (Reconciliation & {
        pending: Entry[];
        count: CountSheet;
        /** The accounts with what the book says each holds, for the transfers of the count. */
        accounts: AccountWithBalance[];
        differences: AccountDifference[];
        /** The counted cash against what was recorded in cash (spec 128, stories 1 to 9). */
        countedCash: CountedCash;
        /** The five lines of the sheet (spec 128, stories 25 to 34). */
        summary: FortnightSummary;
        titheTransfer: TitheTransfer;
        /** The opening balances by fund and account; only in the opening one. */
        openingSheet: OpeningSheet | null;
        /** What the meeting distributes (issue 164); the opening one has none. */
        distribution: OpenDistribution | null;
      })
    | null;
  /** The church has held none yet, so it can still load its opening balances (story 19). */
  canLoadOpening: boolean;
  /** The closed ones, the most recent first (story 57). */
  closed: ClosedReconciliation[];
  /** Who can be marked present. */
  people: ChurchPerson[];
  /** The fortnights left without a reconciliation before the open one, or before one held today (story 43). */
  skipped: string[];
  /** The date a new income proposes (spec 113, stories 21 to 23). */
  incomeDate: string;
  /** The tithes of the fortnight and the previous balance of their fund (spec 113, stories 34 to 38). */
  titheTotals: TitheTotals;
};

/** What the list and the minutes read of each reconciliation. */
const SUMMARY_FIELDS = {
  ...RECONCILIATION_FIELDS,
  realMoney: { select: REAL_MONEY_FIELDS },
  titheTransfer: true,
  countedCash: true,
  distributionSaved: true,
  attendees: { select: { userId: true, name: true, membership: { select: { role: true } } } },
  _count: { select: { entries: true } },
} as const;

const loadSummaries = (tx: Tx) =>
  tx.reconciliation.findMany({ select: SUMMARY_FIELDS, orderBy: [{ closedAt: 'desc' }, { openedAt: 'desc' }] });

type SummaryRow = Awaited<ReturnType<typeof loadSummaries>>[number];

/** The minutes show the name each attendee had at the meeting, not the one they have now (spec #79, story 20). */
function toClosed(
  row: SummaryRow,
  closedRows: SummaryRow[],
  entries: Entry[],
  accounts: MoneyAccount[],
  funds: Fund[],
): ClosedReconciliation {
  const reconciliation = toReconciliation(row);
  const fundId = comparedFund(reconciliation, funds);
  return {
    ...reconciliation,
    attendees: row.attendees.map(({ userId, name, membership }) => ({ userId, name, role: membership.role })).sort(byName),
    entryCount: row._count.entries,
    // The fund General only, or every fund in one closed before issue 173: its minutes keep their figures.
    differences: closingDifferences(
      entriesAtClosing(entries, closedRows, row.id),
      accounts,
      notedMoney(row.realMoney),
      fundId === undefined ? undefined : { fundId, reconciliationId: row.id },
    ),
    titheTransfer: toCents(row.titheTransfer),
  };
}

/** The reconciliations of the user's church. Treasurer and pastors read them. */
export function getReconciliations(db: Db, userId: string, now: Date = new Date()): Promise<Reconciliations> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const people = await loadPeople(tx);
    const rows = await loadSummaries(tx);
    const entries = await loadEntries(tx);
    const accounts = await loadAccounts(tx);
    const funds = await loadFunds(tx);
    const openRow = rows.find((row) => row.status === 'OPEN');
    const closedRows = rows.filter((row) => row.status === 'CLOSED');
    const closed = closedRows.map((row) => toClosed(row, closedRows, entries, accounts, funds));
    const open = openRow
      ? {
          ...(await withCount(tx, toReconciliation(openRow), entries, accounts)),
          accounts: withBalances(accounts, entries, funds),
          differences: accountDifferences(entries, accounts, notedMoney(openRow.realMoney), comparedFund(toReconciliation(openRow), funds)),
          countedCash: countedCashCheck(await loadFunds(tx), pendingEntries(entries), openRow.id, toCents(openRow.countedCash), accounts),
          summary: fortnightSummary(await loadFunds(tx), entries, closed[0] ?? null),
          titheTransfer: titheTransferSummary(await loadFunds(tx), entries, toCents(openRow.titheTransfer)),
          openingSheet: openRow.opening ? openingBalanceSheet(await loadFunds(tx), entries, accounts) : null,
          distribution: await loadDistribution(tx, toReconciliation(openRow), openRow.distributionSaved, funds, entries),
        }
      : null;
    const today = localDate(now);
    const skipped = skippedFortnights(rows.map(toReconciliation), open?.meetingDate ?? today);
    const incomeDate = proposedIncomeDate(today, open?.fortnight ?? null, closed[0]?.fortnight ?? null);
    const totals = titheTotals(await loadFunds(tx), entries, closed[0] ?? null, accounts);
    return { open, closed, people, skipped, canLoadOpening: rows.length === 0, incomeDate, titheTotals: totals };
  });
}

/** A line of the minutes: the row of the book with what the blocks read. */
export type MinutesLine = LedgerRow &
  MinutesRow & {
    /** Dated in a fortnight before (story 56). */
    earlier: boolean;
    /** On a reversal: the reconciliation that took the entry it undoes. */
    reverses: Pick<Reconciliation, 'fortnight' | 'opening'> | null;
    /** Set when it was reversed after this meeting (spec 175, ticket 178). It changes no figure of these minutes. */
    laterReversal: LaterReversal | null;
  };

/** What it takes to link and name another minutes. */
export type MinutesLink = Pick<Reconciliation, 'id' | 'fortnight' | 'opening'>;

export type Minutes = ClosedReconciliation & {
  /** The closed ones of the church held right before and right after (spec 175, story 13). */
  neighbours: { previous: MinutesLink | null; next: MinutesLink | null };
  /** Read as the sheet of the meeting: the summary of the fortnight and the entries by blocks (spec 175). */
  sheet: MinutesSheet<MinutesLine>;
  totals: MinutesTotals;
  /** The counted cash and its difference; null when it was not noted (spec 128, story 7). */
  countedCash: CountedCash | null;
  /** The tithes it took, the 10 % proposed on them and what was moved. */
  tithe: { tithes: bigint; proposal: bigint; transferred: bigint | null };
  /** What it took, by real date; `earlier` marks what is dated in a fortnight before (story 56). */
  movements: MinutesLine[];
};

const toLink = (reconciliation: Reconciliation | null): MinutesLink | null =>
  reconciliation && { id: reconciliation.id, fortnight: reconciliation.fortnight, opening: reconciliation.opening };

function minutesNeighbours(reconciliations: Reconciliation[], id: string): Minutes['neighbours'] {
  const { previous, next } = neighbourReconciliations(reconciliations, id);
  return { previous: toLink(previous), next: toLink(next) };
}

/**
 * The minutes (Acta) of one closed reconciliation of the user's church (story
 * 55). Treasurer and pastors read them. Null for an open one, one that does
 * not exist or one of another church, which is not visible.
 */
export function getMinutes(db: Db, userId: string, reconciliationId: string): Promise<Minutes | null> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const closedRows = (await loadSummaries(tx)).filter((row) => row.status === 'CLOSED');
    const row = closedRows.find((candidate) => candidate.id === reconciliationId);
    if (!row) return null;

    const entries = await loadEntries(tx);
    const accounts = await loadAccounts(tx);
    const funds = (await loadFunds(tx)).sort((a, b) => a.name.localeCompare(b.name, 'es'));
    const summary = toClosed(row, closedRows, entries, accounts, funds);
    const taken = entries.filter((entry) => entry.reconciliationId === row.id);
    const atClosing = entriesAtClosing(entries, closedRows, row.id);
    const catalogs = await loadEntryCatalogs(tx);
    const book = ledger(funds, taken, { ...catalogs, members: await loadMembers(tx), accounts });
    const byId = new Map(entries.map((entry) => [entry.id, entry]));
    // What the closing passed to the book from its distribution, by line and part (issue 165).
    const distribution = await loadClosedLines(tx, row.id);
    const lineItemName = new Map(catalogs.lineItems.map((item) => [item.id, item.name]));
    const closedById = new Map(closedRows.map((closed) => [closed.id, toReconciliation(closed)]));
    // Read from the whole book: the reversal is not among what this one took.
    const reversedLater = laterReversals(entries, [...closedById.values()]);
    const lines = book.rows.map((line): MinutesLine => {
      const entry = byId.get(line.id)!;
      const original = entry.reversesId ? byId.get(entry.reversesId) : undefined;
      const took = original?.reconciliationId ? closedById.get(original.reconciliationId) : undefined;
      const position = distribution.findIndex((one) => one.id === entry.distributionLineId);
      const from = distribution[position];
      return {
        ...line,
        ...(from && {
          distribution: true,
          // Only the parts with money passed to the book: a part in zero is not counted.
          distributionLine: {
            id: from.id,
            position,
            part: from.parts.filter((part) => part.amount > 0n).findIndex((part) => part.accountId === entry.accountId),
          },
          // A transfer has no line item in the book: its line has.
          lineItemName: line.lineItemName ?? lineItemName.get(from.lineItemId) ?? null,
        }),
        reversesDistribution: Boolean(original?.distributionLineId),
        earlier: isLateEntry(line, summary.fortnight),
        reversedType: entry.reversedType ?? null,
        reverses: took ? { fortnight: took.fortnight, opening: took.opening } : null,
        laterReversal: reversedLater.get(line.id) ?? null,
      };
    });
    const countedCash = row.countedCash ? countedCashCheck(funds, taken, row.id, toCents(row.countedCash), accounts) : null;
    return {
      ...summary,
      neighbours: minutesNeighbours(closedRows.map(toReconciliation), row.id),
      countedCash,
      // The previous balance is what the closings before this one took.
      sheet: minutesSheet(funds, accounts, lines, atClosing.filter((entry) => entry.reconciliationId !== row.id), {
        opening: summary.opening ?? false,
        differences: summary.differences,
        countedCash,
        available: availableAtClosing(funds, atClosing, row.id, accounts),
      }),
      totals: minutesTotals(funds, taken, atClosing, accounts, comparedFund(toReconciliation(row), funds)),
      tithe: { ...takenTithes(funds, taken), transferred: summary.titheTransfer },
      movements: lines,
    };
  });
}

async function withCount(tx: Tx, reconciliation: Reconciliation, entries: Entry[], accounts: MoneyAccount[]) {
  const count = countSheet(await loadFunds(tx), await loadMembers(tx), entries, reconciliation.id, accounts);
  return { ...reconciliation, pending: pendingEntries(entries), count };
}

const ALREADY_OPEN = 'Ya hay una conciliación abierta: hay que cerrarla antes de abrir otra.';

type Planned = Pick<Reconciliation, 'meetingDate' | 'fortnight' | 'opening'>;

/**
 * Records the reconciliation `plan` allows. Only one is open per church; the
 * partial unique index keeps it so even if two requests open one at the same
 * moment.
 */
async function open(
  db: Db,
  userId: string,
  now: Date,
  plan: (existing: Pick<Reconciliation, 'status'>[]) => { ok: true; reconciliation: Planned } | Rejection,
): Promise<Reconciliation> {
  try {
    return await asTreasurer(db, userId, async ({ tx, churchId, log }) => {
      const existing = await tx.reconciliation.findMany({ select: { status: true } });
      const { reconciliation } = orThrow(plan(existing));
      const row = await tx.reconciliation.create({
        data: {
          id: randomUUID(),
          churchId,
          fortnight: dateColumn(reconciliation.fortnight),
          meetingDate: dateColumn(reconciliation.meetingDate),
          opening: reconciliation.opening ?? false,
          openedBy: userId,
          openedAt: now,
        },
        select: RECONCILIATION_FIELDS,
      });
      await log({ action: 'reconciliation.opened', entity: 'Reconciliation', entityId: row.id, after: reconciliation });
      return toReconciliation(row);
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new TreasuryError([ALREADY_OPEN]);
    }
    throw error;
  }
}

/** Opens the reconciliation of today's meeting (story 41), named after its fortnight (story 42). */
export function openReconciliation(db: Db, userId: string, now: Date = new Date()): Promise<Reconciliation> {
  return open(db, userId, now, (existing) => planOpen(existing, now));
}

/** Opens the first reconciliation of the church, to load its opening balances (stories 19 to 21). */
export function openOpeningBalances(db: Db, userId: string, now: Date = new Date()): Promise<Reconciliation> {
  return open(db, userId, now, (existing) => planOpenOpening(existing, now));
}

/**
 * Closes the open reconciliation (story 54): it takes every pending entry,
 * whatever its date (story 41), and keeps who was present (story 53). It
 * passes its distribution to the book, dated the day of the meeting (issue
 * 165), and records the transfer to the Diezmo de diezmos for the final
 * amount (stories 50 and 51) unless a line of the distribution already moves
 * it. From then on its entries are not edited or deleted, only reversed, and
 * it is never reopened.
 */
export function closeReconciliation(
  db: Db,
  userId: string,
  input: { reconciliationId: string; attendeeIds: string[] },
): Promise<void> {
  return asTreasurer(db, userId, async (context) => {
    const { tx, churchId, log } = context;
    // The lock makes a second close of the same one wait and then see it closed.
    const row = await lockReconciliation(tx, input.reconciliationId);
    const people = await loadPeople(tx);
    const entries = await loadEntries(tx);
    const noted = row
      ? await tx.reconciliation.findUniqueOrThrow({
          where: { id: row.id },
          select: { realMoney: { select: REAL_MONEY_FIELDS }, titheTransfer: true },
        })
      : null;
    const accounts = await loadAccounts(tx);
    const funds = await loadFunds(tx);
    const compared = row ? comparedFund(row, funds) : undefined;
    const { entryIds, attendeeIds, attendees, fortnight, balancesDate } = orThrow(
      planClose(row, entries, people, input.attendeeIds, notedMoney(noted?.realMoney ?? []), accounts, compared),
    );
    const reconciliationId = row!.id;
    // Each part with money of the distribution goes to the book (issue 165), the template too if it was never touched.
    const lines = await distributionToClose(context, row!);
    const { lineItems } = await loadEntryCatalogs(tx);
    const distributed = orThrow(distributionEntries(lines, { funds, lineItems }, row!)).entries;
    // Added up from the same entries the closing takes; a line of the distribution may already move it.
    const { titheTransfer } = noted!;
    const transfer = orThrow(planTitheTransfer(funds, entries, row!, toCents(titheTransfer), accounts, distributed));
    if (transfer.entry) entryIds.push((await saveEntry(context, userId, transfer.entry)).id);
    for (const planned of distributed) entryIds.push((await saveEntry(context, userId, planned)).id);

    await tx.reconciliationAttendee.createMany({
      data: attendees.map(({ userId: attendee, name }) => ({ churchId, reconciliationId, userId: attendee, name })),
    });
    await tx.entry.updateMany({ where: { id: { in: entryIds }, reconciliationId: null }, data: { reconciliationId } });
    // Only an open one is closed: if another request closed it first, nothing changes here.
    const closed = await tx.reconciliation.updateMany({
      where: { id: reconciliationId, status: 'OPEN' },
      data: {
        status: 'CLOSED',
        closedAt: new Date(),
        closedBy: userId,
        titheTransfer: decimalFromCents(transfer.amount),
        fortnight: dateColumn(fortnight),
      },
    });
    if (closed.count !== 1) throw new TreasuryError(['La conciliación ya está cerrada: no se reabre.']);

    await log({
      action: 'reconciliation.closed',
      entity: 'Reconciliation',
      entityId: reconciliationId,
      before: { status: 'OPEN' },
      after: {
        status: 'CLOSED',
        attendeeIds,
        entryIds,
        titheTransfer: decimalFromCents(transfer.amount),
        titheProposal: decimalFromCents(transfer.proposal),
        // The opening one is renamed on closing: the log keeps what it took and why.
        ...(balancesDate && { fortnight, balancesDate }),
      },
    });
  });
}

/**
 * Notes the real money of one account in the open reconciliation (story 47),
 * with the note that explains its difference (story 49). Saving it again
 * corrects it. The lock keeps it from slipping into one that is closing.
 */
export function noteRealMoney(
  db: Db,
  userId: string,
  input: { reconciliationId: string; accountId: string; amount: string; note: string },
): Promise<void> {
  return asTreasurer(db, userId, async ({ tx, churchId, log }) => {
    const meeting = await lockReconciliation(tx, input.reconciliationId);
    const accounts = await loadAccounts(tx);
    const compared = meeting ? comparedFund(meeting, await loadFunds(tx)) : undefined;
    const { accountId, realMoney } = orThrow(planRealMoney(meeting, input, accounts, await loadEntries(tx), compared));
    const reconciliationId = meeting!.id;

    const key = { reconciliationId_accountId: { reconciliationId, accountId } };
    const row = await tx.reconciliationRealMoney.findUnique({ where: key, select: REAL_MONEY_FIELDS });
    const before = row ? toRealMoney(row) : null;
    if (before && before.amount === realMoney.amount && before.note === realMoney.note) return;

    const values = { amount: decimalFromCents(realMoney.amount), note: realMoney.note };
    await tx.reconciliationRealMoney.upsert({
      where: key,
      create: { churchId, reconciliationId, accountId, ...values },
      update: values,
    });

    const snapshot = (money: RealMoney | null) => ({
      accountId,
      realMoney: money ? decimalFromCents(money.amount) : null,
      realMoneyNote: money?.note ?? null,
    });
    await log({
      action: 'reconciliation.realMoneyNoted',
      entity: 'Reconciliation',
      entityId: reconciliationId,
      before: snapshot(before),
      after: snapshot(realMoney),
    });
  });
}

/**
 * Changes what the open reconciliation will move to the Diezmo de diezmos
 * (story 51). Nothing is recorded in the book until it closes.
 */
export function adjustTitheTransfer(db: Db, userId: string, input: { reconciliationId: string; amount: string }): Promise<void> {
  return asTreasurer(db, userId, async ({ tx, log }) => {
    const meeting = await lockReconciliation(tx, input.reconciliationId);
    const row = meeting
      ? await tx.reconciliation.findUniqueOrThrow({ where: { id: meeting.id }, select: { titheTransfer: true } })
      : null;
    const current = toCents(row?.titheTransfer ?? null);
    const { stored, before, after, proposal } = orThrow(
      planTitheAdjustment(meeting, await loadFunds(tx), await loadEntries(tx), current, input.amount),
    );
    // Nothing to write, nothing to log.
    if (stored === current) return;
    const reconciliationId = meeting!.id;

    await tx.reconciliation.update({
      where: { id: reconciliationId },
      data: { titheTransfer: stored === null ? null : decimalFromCents(stored) },
    });
    await log({
      action: 'reconciliation.titheTransferAdjusted',
      entity: 'Reconciliation',
      entityId: reconciliationId,
      before: { titheTransfer: decimalFromCents(before) },
      after: { titheTransfer: decimalFromCents(after), titheProposal: decimalFromCents(proposal) },
    });
  });
}

/**
 * Notes the total of bills counted at the open reconciliation (spec 128,
 * stories 1 and 5). It is not an entry: no balance changes.
 */
export function noteCountedCash(db: Db, userId: string, input: { reconciliationId: string; amount: string }): Promise<void> {
  return asTreasurer(db, userId, async ({ tx, log }) => {
    const meeting = await lockReconciliation(tx, input.reconciliationId);
    const { amount } = orThrow(planCountedCash(meeting, input.amount));
    const reconciliationId = meeting!.id;
    const row = await tx.reconciliation.findUniqueOrThrow({ where: { id: reconciliationId }, select: { countedCash: true } });
    const before = toCents(row.countedCash);
    if (before === amount) return;

    await tx.reconciliation.update({ where: { id: reconciliationId }, data: { countedCash: decimalFromCents(amount) } });
    await log({
      action: 'reconciliation.countedCashNoted',
      entity: 'Reconciliation',
      entityId: reconciliationId,
      before: { countedCash: before === null ? null : decimalFromCents(before) },
      after: { countedCash: decimalFromCents(amount) },
    });
  });
}
