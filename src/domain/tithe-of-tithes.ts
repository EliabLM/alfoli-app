/**
 * The tithes of a reconciliation and the tithe of tithes proposed on them
 * (spec #1, stories 50 and 51; issue 167). Pure: no database or framework. The
 * app proposes 10 % of the tithes the reconciliation takes, truncated to
 * thousands, in the first line of its distribution; the treasurer can change it
 * or leave it at zero. What is not moved is lost: the next reconciliation only
 * looks at its own tithes. A tithe reversed after it was reconciled counts
 * against the tithes of the one that takes the reversal.
 */

import type { Fund } from './funds';
import { cashAccount, type MoneyAccount } from './accounts';
import { bookAmount, fundBalances, generalFund, incomeKind, type Entry, type PlannedEntry } from './ledger';
import type { Cents } from './money';
import { pendingEntries, type Reconciliation } from './reconciliation';

/** A thousand pesos, in centavos. */
const THOUSAND = 100_000n;

/** 10 % of the total, truncated to thousands of pesos (issue 167): of 12.345.678, 1.234.000. */
export function titheOfTithes(tithes: Cents): Cents {
  // More reversed than given: there is nothing to move.
  if (tithes < 0n) return 0n;
  return (tithes / (10n * THOUSAND)) * THOUSAND;
}

/** The tithes among some entries, cash and transfer, with the reversals of tithes: told by the class of the income (issue 162). */
function tithesAmong(entries: readonly Entry[]): Entry[] {
  return entries.filter((entry) => (entry.type === 'INCOME' || entry.reversedType === 'INCOME') && incomeKind(entry) === 'TITHE');
}

/** The pending tithes: what the open reconciliation will take. */
const pendingTithes = (entries: readonly Entry[]) => tithesAmong(pendingEntries(entries));

const sum = (entries: readonly Entry[]): Cents => entries.reduce((total, entry) => total + bookAmount(entry), 0n);

/** What the previous balances add up: before the first closing only the opening balances; after it, what the closings took. */
export const entriesBehind = (entries: readonly Entry[], lastClosed: TitheTotals['previous']['closed']): Entry[] =>
  entries.filter((entry) => (lastClosed ? entry.reconciliationId : entry.type === 'OPENING_BALANCE'));

export type TitheTotals = {
  /** The pending tithes, what the next closing takes: `total` is the one the 10 % is proposed on. */
  fortnight: { total: Cents; envelopes: Cents; transfers: Cents; /** Of tithes, pending: zero or negative. */ reversals: Cents };
  previous: {
    /** The fund General, tithes and offerings, in every account, as the last closing left it (issue 162). */
    balance: Cents;
    /** The last closed reconciliation; null before the first one, when the balance is the opening one. */
    closed: Pick<Reconciliation, 'fortnight' | 'opening'> | null;
  };
};

/** What the treasurer sees while recording tithes (spec 113, stories 34 to 37). */
export function titheTotals(
  funds: readonly Fund[],
  entries: readonly Entry[],
  lastClosed: TitheTotals['previous']['closed'],
  accounts: readonly MoneyAccount[],
): TitheTotals {
  const pending = pendingTithes(entries);
  const cash = cashAccount(accounts)?.id;
  // In Efectivo it came in an envelope; in any other account, by transfer.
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

/** The Saldo anterior: the fund General as the last closing left it. */
export function previousTithes(
  funds: readonly Fund[],
  entries: readonly Entry[],
  lastClosed: TitheTotals['previous']['closed'],
): TitheTotals['previous'] {
  const fund = generalFund(funds);
  return {
    balance: (fund && fundBalances(entriesBehind(entries, lastClosed)).get(fund.id)) ?? 0n,
    // Only its name: the caller may pass the whole reconciliation.
    closed: lastClosed && { fortnight: lastClosed.fortnight, opening: lastClosed.opening ?? false },
  };
}

export type TitheProposal = {
  /** The pending tithes, those of the open reconciliation. */
  tithes: Cents;
  /** 10 % of them, truncated to thousands. */
  proposal: Cents;
};

/** What the first line of the distribution of the open reconciliation proposes. */
export function titheProposal(entries: readonly Entry[]): TitheProposal {
  const tithes = sum(pendingTithes(entries));
  return { tithes, proposal: titheOfTithes(tithes) };
}

/** The tithes a closed reconciliation took, for its minutes. */
export function takenTithes(taken: readonly Entry[]): Cents {
  return sum(tithesAmong(taken));
}

/** What the entries a closing records from its distribution move to the Diezmo de diezmos. */
export function movedToTitheOfTithes(funds: readonly Fund[], distributed: readonly PlannedEntry[]): Cents {
  const fundId = funds.find((fund) => fund.kind === 'TITHE_OF_TITHES')?.id;
  return distributed
    .filter((entry) => entry.type === 'FUND_TRANSFER' && fundId && entry.toFundId === fundId)
    .reduce((total, entry) => total + entry.amount, 0n);
}
