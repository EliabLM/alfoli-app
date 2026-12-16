import { randomUUID } from 'node:crypto';
import type { MoneyAccount } from '@/domain/accounts';
import type { DateRange } from '@/domain/date-filters';
import type { Page } from '@/domain/pagination';
import { closedPage, type ClosedPageRequest } from '@/domain/reconciliation-page';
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
  planDeletion,
  planRealMoney,
  planTitleChange,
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
import { movedToTitheOfTithes, takenTithes, titheProposal, titheTotals, type TitheTotals } from '@/domain/tithe-of-tithes';
import { Prisma } from '@/generated/prisma/client';
import { availableAtClosing, distributionEntries } from '@/domain/distribution';
import { ledger, type Entry, type LedgerRow } from '@/domain/ledger';
import { ledgerSummary, type LedgerSummary } from '@/domain/ledger-summary';
import { centsFromDecimal, decimalFromCents } from '@/domain/money';
import type { Fund, Rejection } from '@/domain/funds';
import { localDate } from '@/domain/time';
import type { Db } from '../db';
import type { Tx } from '../tenancy';
import { loadAccounts, shareAccounts, withBalances, type AccountWithBalance } from './accounts';
import { asTreasurer, inChurchOf, orThrow, TreasuryError } from './context';
import { loadEntryCatalogs } from './catalogs';
import { distributionToClose, loadClosedLines, loadDistribution, type OpenDistribution } from './distribution';
import { loadFunds, shareSetAsideFunds } from './funds';
import { loadEntries, saveEntry } from './ledger';
import { loadMembers } from './members';

const RECONCILIATION_FIELDS = {
  id: true,
  status: true,
  title: true,
  fortnight: true,
  meetingDate: true,
  openedAt: true,
  closedAt: true,
  opening: true,
  generalFundOnly: true,
} as const;

const REAL_MONEY_FIELDS = { accountId: true, amount: true, note: true } as const;

type RealMoneyRow = { accountId: string; amount: Prisma.Decimal; note: string | null };

const toRealMoney = ({ amount, note }: RealMoneyRow): RealMoney => ({ amount: centsFromDecimal(amount.toFixed(2)), note });

const notedMoney = (rows: readonly RealMoneyRow[]): NotedMoney =>
  Object.fromEntries(rows.map((row) => [row.accountId, toRealMoney(row)]));

const toCents = (amount: Prisma.Decimal | null) => (amount ? centsFromDecimal(amount.toFixed(2)) : null);

type ReconciliationRow = {
  id: string;
  status: Reconciliation['status'];
  title: string;
  fortnight: Date;
  meetingDate: Date;
  openedAt: Date;
  closedAt: Date | null;
  opening: boolean;
  generalFundOnly: boolean;
};

const dateOnly = (date: Date) => date.toISOString().slice(0, 10);
const dateColumn = (date: string) => new Date(`${date}T00:00:00Z`);

function toReconciliation(row: ReconciliationRow): Reconciliation {
  const { id, status, title, openedAt, closedAt, fortnight, meetingDate, opening, generalFundOnly } = row;
  return { id, status, title, openedAt, closedAt, opening, generalFundOnly, fortnight: dateOnly(fortnight), meetingDate: dateOnly(meetingDate) };
}

export async function loadReconciliations(tx: Tx): Promise<Reconciliation[]> {
  return (await tx.reconciliation.findMany({ select: RECONCILIATION_FIELDS })).map(toReconciliation);
}

const byName = (a: ChurchPerson, b: ChurchPerson) => a.name.localeCompare(b.name, 'es');

async function loadPeople(tx: Tx): Promise<ChurchPerson[]> {
  const memberships = await tx.membership.findMany({ select: { userId: true, role: true, user: { select: { name: true } } } });
  return memberships.map(({ userId, role, user }) => ({ userId, role, name: user.name })).sort(byName);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function lockReconciliation(tx: Tx, reconciliationId: string): Promise<Reconciliation | null> {
  if (!UUID.test(reconciliationId)) return null;
  await tx.$executeRaw`SELECT 1 FROM reconciliations WHERE id = ${reconciliationId}::uuid FOR UPDATE`;
  const row = await tx.reconciliation.findUnique({ where: { id: reconciliationId }, select: RECONCILIATION_FIELDS });
  return row ? toReconciliation(row) : null;
}

export type ClosedReconciliation = Reconciliation & {
  attendees: ChurchPerson[];
  entryCount: number;
  differences: AccountDifference[];
  titheTransfer: bigint | null;
};

export type ClosedList = Page<ClosedReconciliation> & { revision: number; filters: DateRange };

export function listClosedReconciliations(db: Db, userId: string, request: ClosedPageRequest = {}): Promise<ClosedList> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const revision = await tx.auditLog.count();
    const closedRows = (await loadSummaries(tx)).filter((row) => row.status === 'CLOSED');
    const byId = new Map(closedRows.map((row) => [row.id, row]));
    const page = closedPage(closedRows.map(toReconciliation), request);
    const entries = await loadEntries(tx);
    const accounts = await loadAccounts(tx);
    const funds = await loadFunds(tx);
    const rows = page.rows.map(({ id }) => toClosed(byId.get(id)!, closedRows, entries, accounts, funds));
    return { ...page, rows, revision, filters: request.filters ?? {} };
  });
}

export type Reconciliations = {
  open:
    | (Reconciliation & {
        pending: Entry[];
        count: CountSheet;
        accounts: AccountWithBalance[];
        differences: AccountDifference[];
        countedCash: CountedCash;
        summary: FortnightSummary;
        ledgerSummary: LedgerSummary;
        openingSheet: OpeningSheet | null;
        distribution: OpenDistribution | null;
      })
    | null;
  canLoadOpening: boolean;
  closed: ClosedReconciliation[];
  people: ChurchPerson[];
  skipped: string[];
  incomeDate: string;
  titheTotals: TitheTotals;
};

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
    differences: closingDifferences(
      entriesAtClosing(entries, closedRows, row.id),
      accounts,
      notedMoney(row.realMoney),
      fundId === undefined ? undefined : { fundId, reconciliationId: row.id },
    ),
    titheTransfer: toCents(row.titheTransfer),
  };
}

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

export type MinutesLine = LedgerRow &
  MinutesRow & {
    earlier: boolean;
    reverses: Pick<Reconciliation, 'title'> | null;
    laterReversal: LaterReversal | null;
  };

export type MinutesLink = Pick<Reconciliation, 'id' | 'title'>;

export type Minutes = ClosedReconciliation & {
  neighbours: { previous: MinutesLink | null; next: MinutesLink | null };
  sheet: MinutesSheet<MinutesLine>;
  totals: MinutesTotals;
  countedCash: CountedCash | null;
  tithe: { tithes: bigint; transferred: bigint | null };
  movements: MinutesLine[];
};

const toLink = (reconciliation: Reconciliation | null): MinutesLink | null =>
  reconciliation && { id: reconciliation.id, title: reconciliation.title };

function minutesNeighbours(reconciliations: Reconciliation[], id: string): Minutes['neighbours'] {
  const { previous, next } = neighbourReconciliations(reconciliations, id);
  return { previous: toLink(previous), next: toLink(next) };
}

export function getMinutes(db: Db, userId: string, reconciliationId: string): Promise<Minutes | null> {
  return inChurchOf(db, userId, ({ tx }) => loadMinutes(tx, reconciliationId));
}

export async function loadMinutes(tx: Tx, reconciliationId: string): Promise<Minutes | null> {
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
  const distribution = await loadClosedLines(tx, row.id);
  const lineItemName = new Map(catalogs.lineItems.map((item) => [item.id, item.name]));
  const closedById = new Map(closedRows.map((closed) => [closed.id, toReconciliation(closed)]));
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
        distributionLine: {
          id: from.id,
          position,
          part: from.parts.filter((part) => part.amount > 0n).findIndex((part) => part.accountId === entry.accountId),
        },
        lineItemName: line.lineItemName ?? lineItemName.get(from.lineItemId) ?? null,
      }),
      reversesDistribution: Boolean(original?.distributionLineId),
      earlier: isLateEntry(line, summary.fortnight),
      reversedType: entry.reversedType ?? null,
      reverses: took ? { title: took.title } : null,
      laterReversal: reversedLater.get(line.id) ?? null,
    };
  });
  const countedCash = row.countedCash ? countedCashCheck(funds, taken, row.id, toCents(row.countedCash), accounts) : null;
  return {
    ...summary,
    neighbours: minutesNeighbours(closedRows.map(toReconciliation), row.id),
    countedCash,
    sheet: minutesSheet(funds, accounts, lines, atClosing.filter((entry) => entry.reconciliationId !== row.id), {
      opening: summary.opening ?? false,
      differences: summary.differences,
      countedCash,
      available: availableAtClosing(funds, atClosing, row.id, accounts),
    }),
    totals: minutesTotals(funds, taken, atClosing, accounts, comparedFund(toReconciliation(row), funds)),
    tithe: { tithes: takenTithes(taken), transferred: summary.titheTransfer },
    movements: lines,
  };
}

async function withCount(tx: Tx, reconciliation: Reconciliation, entries: Entry[], accounts: MoneyAccount[]) {
  const funds = await loadFunds(tx);
  const members = await loadMembers(tx);
  return {
    ...reconciliation,
    pending: pendingEntries(entries),
    count: countSheet(funds, members, entries, reconciliation.id, accounts),
    ledgerSummary: ledgerSummary(funds, members, entries, accounts),
  };
}

const ALREADY_OPEN = 'Ya hay una conciliación abierta: hay que cerrarla antes de abrir otra.';

type Planned = Pick<Reconciliation, 'title' | 'meetingDate' | 'fortnight' | 'opening'>;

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
          title: reconciliation.title,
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

export function openReconciliation(
  db: Db,
  userId: string,
  now: Date = new Date(),
  input: { title?: string } = {},
): Promise<Reconciliation> {
  return open(db, userId, now, (existing) => planOpen(existing, now, input.title));
}

export function openOpeningBalances(db: Db, userId: string, now: Date = new Date()): Promise<Reconciliation> {
  return open(db, userId, now, (existing) => planOpenOpening(existing, now));
}

export function renameReconciliation(
  db: Db,
  userId: string,
  input: { reconciliationId: string; title: string },
): Promise<void> {
  return asTreasurer(db, userId, async ({ tx, log }) => {
    const meeting = await lockReconciliation(tx, input.reconciliationId);
    const { title } = orThrow(planTitleChange(meeting, input.title));
    const { id, title: before } = meeting!;
    if (title === before) return;

    await tx.reconciliation.update({ where: { id }, data: { title } });
    await log({ action: 'reconciliation.titleChanged', entity: 'Reconciliation', entityId: id, before: { title: before }, after: { title } });
  });
}

export function closeReconciliation(
  db: Db,
  userId: string,
  input: { reconciliationId: string; attendeeIds: string[] },
): Promise<void> {
  return asTreasurer(db, userId, async (context) => {
    const { tx, churchId, log } = context;
    const row = await lockReconciliation(tx, input.reconciliationId);
    await shareSetAsideFunds(tx);
    await shareAccounts(tx, (await loadAccounts(tx)).map((account) => account.id));
    const people = await loadPeople(tx);
    const entries = await loadEntries(tx);
    const noted = row
      ? await tx.reconciliation.findUniqueOrThrow({ where: { id: row.id }, select: { realMoney: { select: REAL_MONEY_FIELDS } } })
      : null;
    const accounts = await loadAccounts(tx);
    const funds = await loadFunds(tx);
    const compared = row ? comparedFund(row, funds) : undefined;
    const { entryIds, attendeeIds, attendees, fortnight, balancesDate } = orThrow(
      planClose(row, entries, people, input.attendeeIds, notedMoney(noted?.realMoney ?? []), accounts, compared),
    );
    const reconciliationId = row!.id;
    const { proposal } = titheProposal(entries);
    const lines = await distributionToClose(context, row!, proposal);
    const { lineItems } = await loadEntryCatalogs(tx);
    const distributed = orThrow(distributionEntries(lines, { funds, lineItems, accounts }, row!)).entries;
    const titheTransfer = decimalFromCents(movedToTitheOfTithes(funds, distributed));
    for (const planned of distributed) entryIds.push((await saveEntry(context, userId, planned)).id);

    await tx.reconciliationAttendee.createMany({
      data: attendees.map(({ userId: attendee, name }) => ({ churchId, reconciliationId, userId: attendee, name })),
    });
    await tx.entry.updateMany({ where: { id: { in: entryIds }, reconciliationId: null }, data: { reconciliationId } });
    const closed = await tx.reconciliation.updateMany({
      where: { id: reconciliationId, status: 'OPEN' },
      data: {
        status: 'CLOSED',
        closedAt: new Date(),
        closedBy: userId,
        titheTransfer,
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
        titheTransfer,
        titheProposal: decimalFromCents(proposal),
        ...(balancesDate && { fortnight, balancesDate }),
      },
    });
  });
}

export function deleteReconciliation(db: Db, userId: string, input: { reconciliationId: string }): Promise<void> {
  return asTreasurer(db, userId, async ({ tx, log }) => {
    const meeting = await lockReconciliation(tx, input.reconciliationId);
    if (!meeting && (await wasDeleted(tx, input.reconciliationId))) return;
    orThrow(planDeletion(meeting));
    const { id: reconciliationId, title, fortnight, meetingDate } = meeting!;

    await tx.distributionPart.deleteMany({ where: { line: { reconciliationId } } });
    await tx.distributionLine.deleteMany({ where: { reconciliationId } });
    await tx.reconciliationRealMoney.deleteMany({ where: { reconciliationId } });
    await tx.reconciliationAttendee.deleteMany({ where: { reconciliationId } });
    await tx.entry.updateMany({ where: { looseCashOfId: reconciliationId }, data: { looseCashOfId: null } });
    await tx.entry.updateMany({ where: { countedTransferOfId: reconciliationId }, data: { countedTransferOfId: null } });
    await tx.reconciliation.delete({ where: { id: reconciliationId } });

    await log({ action: 'reconciliation.deleted', entity: 'Reconciliation', entityId: reconciliationId, before: { title, fortnight, meetingDate } });
  });
}

async function wasDeleted(tx: Tx, reconciliationId: string): Promise<boolean> {
  if (!UUID.test(reconciliationId)) return false;
  return Boolean(await tx.auditLog.findFirst({ where: { action: 'reconciliation.deleted', entityId: reconciliationId }, select: { id: true } }));
}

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
