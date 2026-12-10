/**
 * The minutes (Acta) of a closed reconciliation (spec #1, stories 55 and 56).
 * Pure: no database or framework. Nothing of it is stored: it is added up
 * again from the entries the reconciliation took and the book as it was then.
 */

import { originalAccounts, type MoneyAccount } from './accounts';
import type { Fund } from './funds';
import { accountBalances, bookAmount, fundBalances, type Entry, type LedgerRow, type ReversibleType } from './ledger';
import type { Cents } from './money';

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

const kindOf = (entry: Entry) => (entry.type === 'REVERSAL' ? entry.reversedType : entry.type);

const add = <K>(map: Map<K, Cents>, key: K, amount: Cents) => map.set(key, (map.get(key) ?? 0n) + amount);

/** `taken` are the entries of the reconciliation; `atClosing`, the whole book as it was when it closed. */
export function minutesTotals(
  funds: readonly Fund[],
  taken: readonly Entry[],
  atClosing: readonly Entry[],
  /** Without them there are no totals by account: the summary of the fortnight only reads those by fund. */
  accounts: readonly MoneyAccount[] = [],
): MinutesTotals {
  const income = { fund: new Map<string, Cents>(), account: new Map<string, Cents>() };
  const expense = { fund: new Map<string, Cents>(), account: new Map<string, Cents>() };
  for (const entry of taken) {
    const kind = kindOf(entry);
    if (kind !== 'INCOME' && kind !== 'EXPENSE') continue;
    const [column, amount] = kind === 'INCOME' ? [income, bookAmount(entry)] : [expense, -bookAmount(entry)];
    add(column.fund, entry.fundId, amount);
    add(column.account, entry.accountId, amount);
  }
  // A transfer only moves money, so its balances alone are what it brought and took.
  const transfers = taken.filter((entry) => kindOf(entry) === 'FUND_TRANSFER' || kindOf(entry) === 'ACCOUNT_TRANSFER');
  const movedFunds = fundBalances(transfers);
  const movedAccounts = accountBalances(transfers);
  const fundBalance = fundBalances(atClosing);
  const accountBalance = accountBalances(atClosing);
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
  'id' | 'type' | 'fundId' | 'toFundId' | 'accountId' | 'amount' | 'net' | 'memberName' | 'anonymous'
> & {
  /** On a reversal, the type of the entry it undoes. */
  reversedType: ReversibleType | null;
  /** Born of the distribution (reparto) of the closing. The transfer to the Diezmo de diezmos always is. */
  distribution?: boolean;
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
  /** Only the tithes: the subtotal of each account that took any, in the order of the accounts. */
  byAccount: { accountId: string; name: string; amount: Cents }[];
};

/** The summary of the fortnight on top of the minutes, the seven lines of the sheet of the meeting. */
export type MinutesSummary = {
  /** The tithes it took, net of the reversals of tithes it took. */
  tithes: Cents;
  /** The same of the offerings. */
  offerings: Cents;
  /** Tithes plus offerings. */
  fortnight: Cents;
  /** The tithes and offerings funds together, as the closing before this one left them. */
  previous: Cents;
  /** The fortnight plus the previous balance. */
  total: Cents;
  /** What the distribution moved (repartido). */
  distributed: Cents;
  /** The total less what was distributed (queda). The other expenses are only in their block. */
  left: Cents;
};

export type MinutesSheet<R extends MinutesRow = MinutesRow> = { summary: MinutesSummary; blocks: MinutesBlock<R>[] };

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
): MinutesSheet<R> {
  void funds;
  void accounts;
  void rows;
  void before;
  return {
    summary: { tithes: 0n, offerings: 0n, fortnight: 0n, previous: 0n, total: 0n, distributed: 0n, left: 0n },
    blocks: [],
  };
}
