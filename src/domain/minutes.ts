/**
 * The minutes (Acta) of a closed reconciliation (spec #1, stories 55 and 56).
 * Pure: no database or framework. Nothing of it is stored: it is added up
 * again from the entries the reconciliation took and the book as it was then.
 */

import { originalAccounts, type MoneyAccount } from './accounts';
import type { Fund } from './funds';
import { accountBalances, bookAmount, fundBalances, type Entry } from './ledger';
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
