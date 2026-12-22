import type { MoneyAccount } from './accounts';
import type { CatalogItem } from './catalog';
import type { FundLedgerCopy } from './saved-copy';
import { outflowTotals, planOutflow, type FundLedgerRow, type Outflow, type OutflowInput } from './fund-ledger';
import type { Fund, Rejection } from './funds';
import { pendingCountText, type Home } from './home';
import {
  accountBalances,
  bookAmount,
  generalFund,
  incomeKind,
  ledger,
  planAccountTransfer,
  planExpense,
  planIncome,
  type AccountTransferInput,
  type Entry,
  type ExpenseInput,
  type IncomeInput,
  type Ledger,
  type LedgerRow,
  type PlannedEntry,
} from './ledger';
import { entryPosition } from './ledger-page';
import type { Cents } from './money';
import type { Member } from './members';
import type { LedgerCopy } from './saved-copy';
import { titheTotals, type TitheTotals } from './tithe-of-tithes';
import type { Overwritten, UnsentMeeting } from './unsent-meeting';

type UnsentBase = { submissionId: string; deviceAt: Date; appVersion: string };

export type UnsentIncome = UnsentBase & { kind: 'INCOME'; input: IncomeInput };

export type UnsentExpense = UnsentBase & { kind: 'EXPENSE'; input: ExpenseInput };

export type UnsentAccountTransfer = UnsentBase & { kind: 'ACCOUNT_TRANSFER'; input: AccountTransferInput };

export type UnsentOutflow = UnsentBase & { kind: 'OUTFLOW'; input: OutflowInput & { fundId: string } };

export type UnsentMember = UnsentBase & { kind: 'MEMBER'; input: { name: string; type: string } };

export type UnsentEntryItem = UnsentIncome | UnsentExpense | UnsentAccountTransfer;

export type Unsent = UnsentEntryItem | UnsentOutflow | UnsentMeeting | UnsentMember;

export type UnsentItem = Unsent & { entry?: Entry; outflow?: Outflow; member?: Member; errors?: string[] };

export type UnsentInput = Exclude<Unsent, UnsentMeeting>['input'];

export type UnsentCounts = { waiting: number; rejected: number; total: number };

export type Correction = { ok: true; items: UnsentItem[] } | Rejection;

export type UnsentAnswer = { sent: true; entryId: string; overwritten?: Overwritten } | { sent: false; errors: string[] };

export type UnsentCatalogs = {
  funds: readonly Fund[];
  accounts: readonly MoneyAccount[];
  members: readonly Member[];
  ministries?: readonly CatalogItem[];
  lineItems?: readonly CatalogItem[];
};

export type UnsentBook = LedgerCopy & { overdrawnAccounts: string[]; accounts: MoneyAccount[]; titheTotals: TitheTotals };

export const MEMBER_NOT_CORRECTED = 'Un miembro nuevo no se puede corregir: descártelo y créalo de nuevo.';

function plannedEntry(catalogs: UnsentCatalogs, item: UnsentEntryItem): { ok: true; entry: PlannedEntry } | Rejection {
  switch (item.kind) {
    case 'INCOME':
      return planIncome(catalogs, item.input);
    case 'EXPENSE':
      return planExpense({ ...catalogs, ministries: catalogs.ministries ?? [], lineItems: catalogs.lineItems ?? [] }, item.input);
    case 'ACCOUNT_TRANSFER':
      return planAccountTransfer(catalogs, item.input);
  }
}

export function planUnsent(catalogs: UnsentCatalogs, item: UnsentEntryItem): { ok: true; entry: Entry } | Rejection {
  const planned = plannedEntry(catalogs, item);
  if (!planned.ok) return planned;
  return { ok: true, entry: { ...planned.entry, id: item.submissionId, recordedAt: item.deviceAt, reconciliationId: null } };
}

export function planUnsentOutflow(funds: readonly Fund[], item: UnsentOutflow): { ok: true; outflow: Outflow } | Rejection {
  const planned = planOutflow(
    funds.find((fund) => fund.id === item.input.fundId),
    item.input,
  );
  if (!planned.ok) return planned;
  return { ok: true, outflow: { ...planned.outflow, id: item.submissionId, recordedAt: item.deviceAt } };
}

export function unsentOutflows(funds: readonly Fund[], items: readonly Unsent[]): Outflow[] {
  return items.flatMap((item) => {
    if (item.kind !== 'OUTFLOW') return [];
    const planned = planUnsentOutflow(funds, item);
    return planned.ok ? [planned.outflow] : [];
  });
}

const outflowRow = (outflow: Outflow): FundLedgerRow => ({
  id: outflow.id,
  source: 'OUTFLOW',
  type: 'OUTFLOW',
  date: outflow.date,
  concept: outflow.concept,
  amount: outflow.amount,
  in: null,
  out: outflow.amount,
  balance: 0n,
  reconciled: false,
  reversed: false,
  reversible: false,
  reversal: null,
  unsent: true,
});

export function fundBookWithUnsent(copy: FundLedgerCopy, outflows: readonly Outflow[]): FundLedgerCopy {
  if (outflows.length === 0) return copy;
  const sources = [...copy.sources, ...outflows.map(({ id, date, recordedAt }) => ({ id, date, recordedAt }))];
  const positions = new Map(sources.map((source) => [source.id, entryPosition(source)]));
  const positionOf = (row: { id: string }) => positions.get(row.id) ?? '';
  const oldestFirst = inOrder([...copy.book.rows, ...outflows.map(outflowRow)], positionOf);
  let removed = 0n;
  let before = 0n;
  const rows = oldestFirst.map((row) => {
    if (row.unsent) {
      removed += row.amount;
      before -= row.amount;
      return { ...row, balance: before };
    }
    before = row.balance - removed;
    return { ...row, balance: before };
  });
  const balance = copy.book.balance - removed;
  return { ...copy, sources, book: { rows: rows.reverse(), balance, negative: balance < 0n } };
}

export function unsentCounts(items: readonly UnsentItem[]): UnsentCounts {
  const rejected = items.filter((item) => item.errors).length;
  return { waiting: items.length - rejected, rejected, total: items.length };
}

export const CORRECTED_ON_ITS_SCREEN = 'Este cambio se anota de nuevo en la Conciliación.';

export function correctUnsent(items: readonly UnsentItem[], submissionId: string, catalogs: UnsentCatalogs, input: UnsentInput): Correction {
  const current = items.find((item) => item.submissionId === submissionId);
  if (!current) return { ok: false, errors: ['Ese registro ya no está sin enviar.'] };
  const { errors, entry, outflow, ...kept } = current;
  void errors;
  void entry;
  void outflow;
  const corrected = { ...kept, input } as Unsent;
  if (corrected.kind === 'MEETING') return { ok: false, errors: [CORRECTED_ON_ITS_SCREEN] };
  if (corrected.kind === 'MEMBER') return { ok: false, errors: [MEMBER_NOT_CORRECTED] };
  if (corrected.kind === 'OUTFLOW') {
    const planned = planUnsentOutflow(catalogs.funds, corrected);
    if (!planned.ok) return planned;
    return { ok: true, items: items.map((item) => (item === current ? { ...corrected, outflow: planned.outflow } : item)) };
  }
  const planned = planUnsent(catalogs, corrected);
  if (!planned.ok) return planned;
  return { ok: true, items: items.map((item) => (item === current ? { ...corrected, entry: planned.entry } : item)) };
}

export function discardUnsent(items: readonly UnsentItem[], submissionId: string): UnsentItem[] {
  return items.filter((item) => item.submissionId !== submissionId);
}

export function unsentEntries(catalogs: UnsentCatalogs, items: readonly Unsent[]): Entry[] {
  return items.flatMap((item) => {
    if (item.kind === 'OUTFLOW' || item.kind === 'MEETING' || item.kind === 'MEMBER') return [];
    const planned = planUnsent(catalogs, item);
    return planned.ok ? [planned.entry] : [];
  });
}

const sum = (amounts: Iterable<Cents>): Cents => [...amounts].reduce((total, amount) => total + amount, 0n);

function byAccountWith(byAccount: Ledger['byAccount'], accounts: readonly MoneyAccount[], change: ReadonlyMap<string, Cents>): Ledger['byAccount'] {
  const before = new Map(byAccount.map((item) => [item.accountId, item.balance]));
  const balance = (id: string) => (before.get(id) ?? 0n) + (change.get(id) ?? 0n);
  return [...accounts.filter((account) => account.active), ...accounts.filter((account) => !account.active)]
    .filter((account) => account.active || balance(account.id) !== 0n)
    .map((account) => ({ accountId: account.id, name: account.name, active: account.active, balance: balance(account.id) }));
}

function inOrder<Row extends { id: string }>(rows: readonly Row[], positionOf: (row: Row) => string): Row[] {
  return [...rows].sort((a, b) => {
    const [first, second] = [positionOf(a), positionOf(b)];
    return first < second ? -1 : first > second ? 1 : 0;
  });
}

function rowsWith(saved: readonly LedgerRow[], added: readonly LedgerRow[], positionOf: (row: LedgerRow) => string, total: Cents): LedgerRow[] {
  let earlier = 0n;
  const rows = inOrder([...saved, ...added], positionOf).map((row) => {
    if (row.unsent) {
      earlier += row.net;
      return row;
    }
    return earlier === 0n ? row : { ...row, balance: row.balance + earlier };
  });
  let after = total;
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    if (rows[index].unsent) rows[index] = { ...rows[index], balance: after };
    after -= rows[index].net;
  }
  return rows;
}

export function bookWithUnsent<B extends UnsentBook>(book: B, entries: readonly Entry[], catalogs: UnsentCatalogs): B {
  if (entries.length === 0) return book;
  const fundId = generalFund(catalogs.funds)?.id;
  const added = ledger(catalogs.funds, entries, { accounts: catalogs.accounts, members: catalogs.members, fundId }).rows.map(
    (row): LedgerRow => ({ ...row, unsent: true }),
  );
  const positions = { ...book.positions, ...Object.fromEntries(entries.map((entry) => [entry.id, entryPosition(entry)])) };
  const positionOf = (row: LedgerRow) => positions[row.id] ?? `${row.date} `;
  const total = book.total + sum(added.map((row) => row.net));
  const change = accountBalances(entries, fundId);
  const byAccount = byAccountWith(book.byAccount, book.accounts, change);
  const balance = new Map(byAccount.map((item) => [item.accountId, item.balance]));
  const more = titheTotals(catalogs.funds, entries, null, book.accounts).fortnight;
  const { fortnight } = book.titheTotals;
  const rows = rowsWith(book.rows, added, positionOf, total);
  const shown = new Map(rows.map((row) => [row.id, row]));
  const earlier = (row: LedgerRow) => sum(added.filter((item) => positionOf(item) < positionOf(row)).map((item) => item.net));
  const related = inOrder(
    [
      ...book.relatedParty.rows.map((row) => shown.get(row.id) ?? { ...row, balance: row.balance + earlier(row) }),
      ...rows.filter((row) => row.unsent && row.relatedParty),
    ],
    positionOf,
  );
  return {
    ...book,
    rows,
    positions,
    byAccount,
    total,
    relatedParty: {
      rows: related,
      total: book.relatedParty.total - sum(added.filter((row) => row.relatedParty).map((row) => row.net)),
    },
    overdrawnAccounts: book.accounts.filter((account) => (balance.get(account.id) ?? 0n) < 0n).map((account) => account.id),
    titheTotals: {
      ...book.titheTotals,
      fortnight: {
        total: fortnight.total + more.total,
        envelopes: fortnight.envelopes + more.envelopes,
        transfers: fortnight.transfers + more.transfers,
        reversals: fortnight.reversals + more.reversals,
      },
    },
  };
}

const incomesOf = (entries: readonly Entry[], kind: 'TITHE' | 'OFFERING') =>
  entries.filter((entry) => (entry.type === 'INCOME' || entry.reversedType === 'INCOME') && incomeKind(entry) === kind);

function homeWithOutflows(view: Home, outflows: readonly Outflow[]): Home {
  if (outflows.length === 0) return view;
  const taken = outflowTotals(outflows);
  const funds = view.balances.funds.map((fund) => ({ ...fund, balance: fund.balance - (taken.get(fund.id) ?? 0n) }));
  return { ...view, balances: { ...view.balances, funds } };
}

export function homeWithUnsent(view: Home, entries: readonly Entry[], accounts: readonly MoneyAccount[], outflows: readonly Outflow[] = []): Home {
  return homeWithOutflows(homeWithEntries(view, entries, accounts), outflows);
}

function homeWithEntries(view: Home, entries: readonly Entry[], accounts: readonly MoneyAccount[]): Home {
  if (entries.length === 0) return view;
  const change = accountBalances(entries);
  const { general } = view.balances;
  const listed = new Set(general.byAccount.map((item) => item.accountId));
  const byAccount = [
    ...general.byAccount.map((item) => ({ ...item, balance: item.balance + (change.get(item.accountId) ?? 0n) })),
    ...accounts
      .filter((account) => !listed.has(account.id) && (change.get(account.id) ?? 0n) !== 0n)
      .map((account) => ({ accountId: account.id, name: account.name, balance: change.get(account.id) ?? 0n })),
  ];

  const { nextMeeting } = view;
  const tithes = incomesOf(entries, 'TITHE');
  const offerings = incomesOf(entries, 'OFFERING');
  const counts = {
    tithes: nextMeeting.counts.tithes + tithes.filter((entry) => entry.type === 'INCOME').length,
    offerings: nextMeeting.counts.offerings + offerings.filter((entry) => entry.type === 'INCOME').length,
  };
  const registered = nextMeeting.pending !== null || tithes.length + offerings.length > 0;
  const pendingTithes = (nextMeeting.pending?.tithes ?? 0n) + sum(tithes.map(bookAmount));
  const pendingOfferings = (nextMeeting.pending?.offerings ?? 0n) + sum(offerings.map(bookAmount));
  return {
    ...view,
    balances: { ...view.balances, general: { total: general.total + sum(change.values()), byAccount } },
    nextMeeting: {
      ...nextMeeting,
      counts,
      pending: registered
        ? { tithes: pendingTithes, offerings: pendingOfferings, total: pendingTithes + pendingOfferings, count: pendingCountText(counts.tithes, counts.offerings) }
        : null,
      nextStep: registered ? null : nextMeeting.nextStep,
    },
  };
}

export type UnsentFigures = { income: Cents; expense: Cents; net: Cents; outflow: Cents; outflows: Map<string, Cents>; byAccount: Map<string, Cents> };

export function unsentFigures(entries: readonly Entry[], outflows: readonly Outflow[] = []): UnsentFigures {
  const amounts = entries.map(bookAmount);
  const income = sum(amounts.filter((amount) => amount > 0n));
  const expense = -sum(amounts.filter((amount) => amount < 0n));
  return { income, expense, net: income - expense, outflow: sum(outflows.map(({ amount }) => amount)), outflows: outflowTotals(outflows), byAccount: accountBalances(entries) };
}
