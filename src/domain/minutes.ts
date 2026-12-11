/**
 * The minutes (Acta) of a closed reconciliation (spec #1, stories 55 and 56).
 * Pure: no database or framework. Nothing of it is stored: it is added up
 * again from the entries the reconciliation took and the book as it was then.
 */

import { originalAccounts, type MoneyAccount } from './accounts';
import type { Fund } from './funds';
import {
  accountBalances,
  bookAmount,
  fundBalances,
  generalFund,
  incomeKind,
  type Entry,
  type LedgerRow,
  type ReversibleType,
} from './ledger';
import type { CountedCash } from './count';
import { distributionSheet, type AvailableMoney, type DistributionSheet } from './distribution';
import type { Cents } from './money';
import type { AccountDifference, Reconciliation } from './reconciliation';

/**
 * Whether the date of an entry belongs to a fortnight before the one of the
 * reconciliation that took it: it came in late (story 56). The quincena of the
 * 30th starts on the 16th; the one of the 15th, on the 1st.
 */
export function isEarlierDated(date: string, fortnight: string): boolean {
  const [year, month, day] = fortnight.split('-').map(Number);
  // Day 0 of a month is the last day of the month before (`month - 1` is this one).
  const previous = day === 15 ? Date.UTC(year, month - 1, 0) : Date.UTC(year, month - 1, 15);
  return date <= new Date(previous).toISOString().slice(0, 10);
}

/** Whether the minutes mark an entry as late: an opening balance never is, it dates from before the book. */
export function isLateEntry({ type, date }: Pick<Entry, 'type' | 'date'>, fortnight: string): boolean {
  return type !== 'OPENING_BALANCE' && isEarlierDated(date, fortnight);
}

/** The reversal of an entry, made after the meeting that took it. */
export type LaterReversal = {
  /** The closed reconciliation that took the reversal; null while it is pending. */
  takenBy: Pick<Reconciliation, 'id' | 'fortnight' | 'opening'> | null;
};

/** The reversed entries of the book, by id. `closed` are the closed reconciliations of the church. */
export function laterReversals(
  entries: readonly Entry[],
  closed: readonly Pick<Reconciliation, 'id' | 'fortnight' | 'opening'>[],
): Map<string, LaterReversal> {
  const taken = new Map(closed.map((reconciliation) => [reconciliation.id, reconciliation]));
  return new Map(
    entries.flatMap(({ reversesId, reconciliationId }) =>
      reversesId ? [[reversesId, { takenBy: taken.get(reconciliationId ?? '') ?? null }] as const] : [],
    ),
  );
}

export type TotalsLine = {
  id: string;
  /** Incomes and expenses of the reconciliation; a reversal takes back from the column of its original. */
  income: Cents;
  expense: Cents;
  /** What the transfers brought (positive) or took away (negative). */
  transfers: Cents;
  /** What was left when the reconciliation closed. */
  balance: Cents;
};

export type MinutesTotals = {
  /** The funds that moved or held money, in the order given. */
  byFund: (TotalsLine & { name: string })[];
  /** Efectivo and the first digital account, and any other that moved or held money, in the order given. */
  byAccount: (TotalsLine & { name: string })[];
  total: { income: Cents; expense: Cents; balance: Cents };
};

const kindOf = (entry: Pick<Entry, 'type' | 'reversedType'>) => (entry.type === 'REVERSAL' ? entry.reversedType : entry.type);

const add = <K>(map: Map<K, Cents>, key: K, amount: Cents) => map.set(key, (map.get(key) ?? 0n) + amount);

/** `taken` are the entries of the reconciliation; `atClosing`, the whole book as it was when it closed. */
export function minutesTotals(
  funds: readonly Fund[],
  taken: readonly Entry[],
  atClosing: readonly Entry[],
  /** Without them there are no totals by account: the summary of the fortnight only reads those by fund. */
  accounts: readonly MoneyAccount[] = [],
  /** The fund the accounts are compared with: the General (issue 173); without it, every fund. */
  fundId?: string,
): MinutesTotals {
  const income = { fund: new Map<string, Cents>(), account: new Map<string, Cents>() };
  const expense = { fund: new Map<string, Cents>(), account: new Map<string, Cents>() };
  for (const entry of taken) {
    const kind = kindOf(entry);
    if (kind !== 'INCOME' && kind !== 'EXPENSE') continue;
    const [column, amount] = kind === 'INCOME' ? [income, bookAmount(entry)] : [expense, -bookAmount(entry)];
    add(column.fund, entry.fundId, amount);
    if (fundId === undefined || entry.fundId === fundId) add(column.account, entry.accountId, amount);
  }
  // A transfer only moves money, so its balances alone are what it brought and took.
  const transfers = taken.filter((entry) => kindOf(entry) === 'FUND_TRANSFER' || kindOf(entry) === 'ACCOUNT_TRANSFER');
  const movedFunds = fundBalances(transfers);
  const movedAccounts = accountBalances(transfers, fundId);
  const fundBalance = fundBalances(atClosing);
  const accountBalance = accountBalances(atClosing, fundId);
  const moved = (line: TotalsLine) => Boolean(line.income || line.expense || line.transfers || line.balance);

  const byFund = funds
    .map((fund) => ({
      id: fund.id,
      name: fund.name,
      income: income.fund.get(fund.id) ?? 0n,
      expense: expense.fund.get(fund.id) ?? 0n,
      transfers: movedFunds.get(fund.id) ?? 0n,
      balance: fundBalance.get(fund.id) ?? 0n,
    }))
    .filter(moved);
  const always = new Set(originalAccounts(accounts).map((account) => account.id));
  const byAccount = accounts
    .map((account) => ({
      id: account.id,
      name: account.name,
      income: income.account.get(account.id) ?? 0n,
      expense: expense.account.get(account.id) ?? 0n,
      transfers: movedAccounts.get(account.id) ?? 0n,
      balance: accountBalance.get(account.id) ?? 0n,
    }))
    .filter((line) => always.has(line.id) || moved(line));
  const sum = (amounts: Cents[]) => amounts.reduce((total, amount) => total + amount, 0n);

  return {
    byFund,
    byAccount,
    total: {
      income: sum(byFund.map((line) => line.income)),
      expense: sum(byFund.map((line) => line.expense)),
      balance: sum(byFund.map((line) => line.balance)),
    },
  };
}

/**
 * A line of the book the reconciliation took, as the minutes read it (spec
 * 175, ticket 176). The minutes keep the whole row: what is not read here
 * (names, the mark of an earlier date) goes through to the screen.
 */
export type MinutesRow = Pick<
  LedgerRow,
  'id' | 'type' | 'fundId' | 'incomeClass' | 'toFundId' | 'accountId' | 'amount' | 'net' | 'memberName' | 'anonymous'
> & {
  /** On a reversal, the type of the entry it undoes. */
  reversedType: ReversibleType | null;
  /** Born of the distribution (reparto) of the closing. The transfer to the Diezmo de diezmos always is. */
  distribution?: boolean;
  /** The line of the distribution it was born of (issue 165): its place in the distribution, and the place of its part in the line. */
  distributionLine?: { id: string; position: number; part: number } | null;
  /** On a reversal: the entry it undoes was born of a distribution (issue 165). */
  reversesDistribution?: boolean;
};

/** The blocks of the minutes, in the order they are read. */
export type MinutesBlockKind =
  | 'OPENING'
  | 'TITHES'
  | 'OFFERINGS'
  | 'OTHER_INCOMES'
  | 'DISTRIBUTION'
  | 'OTHER_EXPENSES'
  | 'TRANSFERS'
  | 'REVERSALS';

export type MinutesBlock<R extends MinutesRow = MinutesRow> = {
  kind: MinutesBlockKind;
  rows: R[];
  /**
   * What the block adds up, with its sign: an expense takes away and a
   * reversal goes the other way of its original. The distribution and the
   * transfers add up what they move.
   */
  subtotal: Cents;
  /**
   * Only the tithes (the subtotal of each account that took any) and the opening
   * balances (every account of the closing, even with nothing), in the order of
   * the accounts.
   */
  byAccount: MinutesAccountLine[];
};

export type MinutesAccountLine = {
  accountId: string;
  name: string;
  amount: Cents;
  /** Only on the opening balances: the real money of an account that did not square or has a note. */
  check?: AccountDifference;
};

/** The control at the end of the minutes (ticket 177): what the book said and the money there was at the closing. */
export type MinutesControl = {
  accounts: AccountDifference[];
  /** Null when it was not noted. */
  countedCash: CountedCash | null;
};

/** What the closing saved or left, besides the entries it took. */
export type MinutesClosing = {
  /** The opening reconciliation, that of the opening balances. */
  opening: boolean;
  /** Each account as it was at the closing (`closingDifferences`). */
  differences: readonly AccountDifference[];
  countedCash: CountedCash | null;
  /** The money of the fund General in each account before the distribution of the closing (issue 165). */
  available?: readonly AvailableMoney[];
};

/** The summary of the fortnight on top of the minutes, the seven lines of the sheet of the meeting. */
export type MinutesSummary = {
  /** The tithes it took, net of the reversals of tithes it took. */
  tithes: Cents;
  /** The same of the offerings. */
  offerings: Cents;
  /** Tithes plus offerings. */
  fortnight: Cents;
  /** The fund General, tithes and offerings, as the closing before this one left it (issue 162). */
  previous: Cents;
  /** The fortnight plus the previous balance. */
  total: Cents;
  /** What the distribution moved (repartido). */
  distributed: Cents;
  /** The total less what was distributed (queda). The other expenses are only in their block. */
  left: Cents;
};

export type MinutesSheet<R extends MinutesRow = MinutesRow> = {
  summary: MinutesSummary;
  blocks: MinutesBlock<R>[];
  /** Null on the opening one: there was no count. */
  control: MinutesControl | null;
  /** What there was to distribute, what was distributed and what is left, in each account (issue 165); null with no distribution. */
  distribution: DistributionSheet | null;
};

/**
 * The minutes read as the sheet of the meeting: the summary of the fortnight
 * and the entries it took by blocks, each with its subtotal; an empty block is
 * not there. `rows` come in the order of the book; `before` are the entries
 * the reconciliations closed before this one took.
 */
export function minutesSheet<R extends MinutesRow>(
  funds: readonly Fund[],
  accounts: readonly Pick<MoneyAccount, 'id' | 'name'>[],
  rows: readonly R[],
  before: readonly Entry[],
  closing: MinutesClosing,
): MinutesSheet<R> {
  const fundKind = new Map(funds.map((fund) => [fund.id, fund]));
  // Tithe or offering by the class of the income, in the fund General (issue 162).
  const incomeOf = (row: MinutesRow) => incomeKind(row);
  const isTitheOfTithes = (row: MinutesRow) =>
    row.type === 'FUND_TRANSFER' && fundKind.get(row.toFundId ?? '')?.kind === 'TITHE_OF_TITHES';

  const blockOf = (row: R): MinutesBlockKind => {
    if (row.type === 'REVERSAL') return 'REVERSALS';
    if (row.type === 'OPENING_BALANCE') return 'OPENING';
    // The opening one has no distribution: what it moved is read as any transfer or expense.
    // Only money going out is distributed: an income marked so would leave the tithes or the offerings.
    const goesOut = row.type === 'EXPENSE' || row.type === 'FUND_TRANSFER';
    if (!closing.opening && goesOut && (row.distribution || isTitheOfTithes(row))) return 'DISTRIBUTION';
    if (row.type === 'INCOME') {
      const kind = incomeOf(row);
      return kind === 'TITHE' ? 'TITHES' : kind === 'OFFERING' ? 'OFFERINGS' : 'OTHER_INCOMES';
    }
    return row.type === 'EXPENSE' ? 'OTHER_EXPENSES' : 'TRANSFERS';
  };

  const grouped = new Map<MinutesBlockKind, R[]>(BLOCK_ORDER.map((kind) => [kind, []]));
  for (const row of rows) grouped.get(blockOf(row))!.push(row);
  // The tithe of tithes is the first line of the distribution, as on paper; then the lines and their parts in their order.
  const place = (row: MinutesRow) => [Number(!isTitheOfTithes(row)), row.distributionLine?.position ?? -1, row.distributionLine?.part ?? -1];
  grouped.get('DISTRIBUTION')!.sort((a, b) => {
    const [x, y] = [place(a), place(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  grouped.get('TITHES')!.sort(byMember);

  // The opening one always reads its balances by account, even if they are all zero.
  const shown = (kind: MinutesBlockKind) => grouped.get(kind)!.length > 0 || (closing.opening && kind === 'OPENING');
  const blocks = BLOCK_ORDER.filter(shown).map((kind): MinutesBlock<R> => {
    const blockRows = grouped.get(kind)!;
    const moves = kind === 'DISTRIBUTION' || kind === 'TRANSFERS';
    return {
      kind,
      rows: blockRows,
      subtotal: sum(blockRows.map((row) => (moves ? row.amount : row.net))),
      byAccount:
        kind === 'TITHES'
          ? subtotalByAccount(blockRows, accounts)
          : kind === 'OPENING'
            ? openingByAccount(blockRows, accounts, closing.differences)
            : [],
    };
  });

  // The incomes of the summary are net: a reversal of a tithe takes back from the tithes.
  const incomes = (kind: 'TITHE' | 'OFFERING') =>
    sum(rows.filter((row) => kindOf(row) === 'INCOME' && incomeOf(row) === kind).map((row) => row.net));
  const tithes = incomes('TITHE');
  const offerings = incomes('OFFERING');
  const general = generalFund(funds);
  const previous = (general && fundBalances(before).get(general.id)) || 0n;
  const total = tithes + offerings + previous;
  const distributionBlock = blocks.find((one) => one.kind === 'DISTRIBUTION');
  // A line of a distribution before, reversed, gives back what it took (issue 165): what is left still adds up.
  const givenBack = sum(rows.filter((row) => row.type === 'REVERSAL' && row.reversesDistribution).map((row) => row.amount));
  const distributed = (distributionBlock?.subtotal ?? 0n) - givenBack;
  return {
    summary: { tithes, offerings, fortnight: tithes + offerings, previous, total, distributed, left: total - distributed },
    blocks,
    control: closing.opening ? null : { accounts: [...closing.differences], countedCash: closing.countedCash },
    // Only a distribution its closing passed to the book has the money of the block; the minutes before keep their foot.
    distribution: distributionBlock?.rows.some((row) => row.distributionLine)
      ? distributionMoney(distributionBlock.rows, accounts, closing.available ?? [])
      : null,
  };
}

const BLOCK_ORDER: MinutesBlockKind[] = [
  'OPENING',
  'TITHES',
  'OFFERINGS',
  'OTHER_INCOMES',
  'DISTRIBUTION',
  'OTHER_EXPENSES',
  'TRANSFERS',
  'REVERSALS',
];

const sum = (amounts: readonly Cents[]) => amounts.reduce((total, amount) => total + amount, 0n);

/**
 * What the meeting had to distribute, what it distributed and what is left, in
 * each account (issue 165): the accounts that had money or that a part came out of.
 */
function distributionMoney(
  rows: readonly MinutesRow[],
  accounts: readonly Pick<MoneyAccount, 'id' | 'name'>[],
  available: readonly AvailableMoney[],
): DistributionSheet {
  const used = new Set(rows.map((row) => row.accountId));
  const money = accounts.flatMap((account): AvailableMoney[] => {
    const had = available.find((one) => one.accountId === account.id)?.available ?? 0n;
    return had !== 0n || used.has(account.id) ? [{ accountId: account.id, name: account.name, available: had }] : [];
  });
  return distributionSheet(money, rows.map((row) => ({ parts: [{ accountId: row.accountId, amount: row.amount }] })));
}

/** By member, whatever the capitals or accents; the anonymous ones last, in the order of the book. */
function byMember(a: MinutesRow, b: MinutesRow): number {
  if (!a.memberName || !b.memberName) return Number(!a.memberName) - Number(!b.memberName);
  return a.memberName.localeCompare(b.memberName, 'es', { sensitivity: 'base' });
}

function subtotalByAccount(rows: readonly MinutesRow[], accounts: readonly Pick<MoneyAccount, 'id' | 'name'>[]) {
  const amounts = new Map<string, Cents>();
  for (const row of rows) add(amounts, row.accountId, row.net);
  return accounts
    .filter((account) => amounts.has(account.id))
    .map((account) => ({ accountId: account.id, name: account.name, amount: amounts.get(account.id)! }));
}

/**
 * What each account held when the book started: every account of the closing,
 * with nothing too. The opening one has no control, so a real money that did
 * not square, or its note, stays on the line of its account.
 */
function openingByAccount(
  rows: readonly MinutesRow[],
  accounts: readonly Pick<MoneyAccount, 'id' | 'name'>[],
  differences: readonly AccountDifference[],
): MinutesAccountLine[] {
  const amounts = new Map<string, Cents>();
  for (const row of rows) add(amounts, row.accountId, row.net);
  const atClosing = new Map(differences.map((line) => [line.accountId, line]));
  return accounts
    .filter((account) => amounts.has(account.id) || atClosing.has(account.id))
    .map((account) => {
      const line = atClosing.get(account.id);
      return {
        accountId: account.id,
        name: account.name,
        amount: amounts.get(account.id) ?? 0n,
        ...(line && (line.difference || line.note) ? { check: line } : {}),
      };
    });
}
