import type { Fund } from './funds';
import { cashAccount, type MoneyAccount } from './accounts';
import { bookAmount, fundBalances, generalFund, incomeKind, type Entry, type PlannedEntry } from './ledger';
import type { Cents } from './money';
import { pendingEntries, type Reconciliation } from './reconciliation';

const THOUSAND = 100_000n;

export function titheOfTithes(tithes: Cents): Cents {
  if (tithes < 0n) return 0n;
  return (tithes / (10n * THOUSAND)) * THOUSAND;
}

function tithesAmong(entries: readonly Entry[]): Entry[] {
  return entries.filter((entry) => (entry.type === 'INCOME' || entry.reversedType === 'INCOME') && incomeKind(entry) === 'TITHE');
}

const pendingTithes = (entries: readonly Entry[]) => tithesAmong(pendingEntries(entries));

const sum = (entries: readonly Entry[]): Cents => entries.reduce((total, entry) => total + bookAmount(entry), 0n);

export const entriesBehind = (entries: readonly Entry[], lastClosed: TitheTotals['previous']['closed']): Entry[] =>
  entries.filter((entry) => (lastClosed ? entry.reconciliationId : entry.type === 'OPENING_BALANCE'));

export type TitheTotals = {
  fortnight: { total: Cents; envelopes: Cents; transfers: Cents; reversals: Cents };
  previous: {
    balance: Cents;
    closed: Pick<Reconciliation, 'fortnight' | 'opening'> | null;
  };
};

export function titheTotals(
  funds: readonly Fund[],
  entries: readonly Entry[],
  lastClosed: TitheTotals['previous']['closed'],
  accounts: readonly MoneyAccount[],
): TitheTotals {
  const pending = pendingTithes(entries);
  const cash = cashAccount(accounts)?.id;
  const incomes = (inCash: boolean) =>
    sum(pending.filter((entry) => entry.type === 'INCOME' && (entry.accountId === cash) === inCash));
  return {
    fortnight: {
      total: sum(pending),
      envelopes: incomes(true),
      transfers: incomes(false),
      reversals: sum(pending.filter((entry) => entry.type === 'REVERSAL')),
    },
    previous: previousTithes(funds, entries, lastClosed),
  };
}

export function previousTithes(
  funds: readonly Fund[],
  entries: readonly Entry[],
  lastClosed: TitheTotals['previous']['closed'],
): TitheTotals['previous'] {
  const fund = generalFund(funds);
  return {
    balance: (fund && fundBalances(entriesBehind(entries, lastClosed)).get(fund.id)) ?? 0n,
    closed: lastClosed && { fortnight: lastClosed.fortnight, opening: lastClosed.opening ?? false },
  };
}

export type TitheProposal = {
  tithes: Cents;
  proposal: Cents;
};

export function titheProposal(entries: readonly Entry[]): TitheProposal {
  const tithes = sum(pendingTithes(entries));
  return { tithes, proposal: titheOfTithes(tithes) };
}

export function takenTithes(taken: readonly Entry[]): Cents {
  return sum(tithesAmong(taken));
}

export function movedToTitheOfTithes(funds: readonly Fund[], distributed: readonly PlannedEntry[]): Cents {
  const fundId = funds.find((fund) => fund.kind === 'TITHE_OF_TITHES')?.id;
  return distributed
    .filter((entry) => entry.type === 'FUND_TRANSFER' && fundId && entry.toFundId === fundId)
    .reduce((total, entry) => total + entry.amount, 0n);
}
