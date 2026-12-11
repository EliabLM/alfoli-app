/**
 * The transfer to the Diezmo de diezmos of a reconciliation (spec #1, stories
 * 50 and 51). Pure: no database or framework. The app proposes 10 % of the
 * tithes the reconciliation takes, truncated to the peso; the treasurer can
 * change it or leave it at zero. What is not moved is lost: the next
 * reconciliation only looks at its own tithes. A tithe reversed after it was
 * reconciled counts against the tithes of the one that takes the reversal.
 */

import type { Fund, Rejection } from './funds';
import { cashAccount, type MoneyAccount } from './accounts';
import { bookAmount, fundBalances, generalFund, incomeKind, planFundTransfer, type Entry, type PlannedEntry } from './ledger';
import { parsePesos, type Cents } from './money';
import { openRejection, pendingEntries, type Reconciliation } from './reconciliation';

const TRANSFER_CONCEPT = 'Traslado al Diezmo de diezmos';

/** 10 % of the total, truncated to the peso (a tenth of the centavos, in whole pesos). */
export function titheOfTithes(tithes: Cents): Cents {
  // More reversed than given: there is nothing to move.
  if (tithes < 0n) return 0n;
  return (tithes / 1000n) * 100n;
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

export type TitheTransfer = {
  /** The tithes of the reconciliation. */
  tithes: Cents;
  /** 10 % of them. */
  proposal: Cents;
  /** What the closing will move. */
  amount: Cents;
  /** The treasurer chose an amount other than the proposal. */
  adjusted: boolean;
};

/** The tithes a closed reconciliation took and the 10 % that was proposed on them, for its minutes. */
export function takenTithes(funds: readonly Fund[], taken: readonly Entry[]): { tithes: Cents; proposal: Cents } {
  const tithes = sum(tithesAmong(taken));
  return { tithes, proposal: titheOfTithes(tithes) };
}

/** `stored` is the amount the treasurer chose, or null while it follows the proposal. */
export function titheTransferSummary(funds: readonly Fund[], entries: readonly Entry[], stored: Cents | null): TitheTransfer {
  const tithes = sum(pendingTithes(entries));
  const proposal = titheOfTithes(tithes);
  return { tithes, proposal, amount: stored ?? proposal, adjusted: stored !== null };
}

/**
 * Changes what the open reconciliation will move. Any amount in whole pesos,
 * zero included; typing the proposal itself goes back to following it.
 */
export function planTitheAdjustment(
  reconciliation: Pick<Reconciliation, 'status'> | null,
  funds: readonly Fund[],
  entries: readonly Entry[],
  stored: Cents | null,
  input: string,
): { ok: true; stored: Cents | null; before: Cents; after: Cents; proposal: Cents } | Rejection {
  const rejection = openRejection(reconciliation);
  if (rejection) return rejection;
  const parsed = parsePesos(input, { allowZero: true });
  if (!parsed.ok) return parsed;

  const { proposal, amount: before } = titheTransferSummary(funds, entries, stored);
  const after = parsed.cents;
  return { ok: true, stored: after === proposal ? null : after, before, after, proposal };
}

/** The account where most of the tithes came; Efectivo when even. */
function mainAccount(tithes: readonly Entry[], accounts: readonly MoneyAccount[]): string {
  const cash = cashAccount(accounts)?.id ?? '';
  const by = new Map<string, Cents>();
  for (const entry of tithes) by.set(entry.accountId, (by.get(entry.accountId) ?? 0n) + bookAmount(entry));
  let main = cash;
  for (const [accountId, amount] of by) if (amount > (by.get(main) ?? 0n)) main = accountId;
  return main;
}

/**
 * The transfer between funds the closing records, from the tithes to the
 * Diezmo de diezmos; none when the amount is zero, or when a line of the
 * distribution already moves it (issue 165): then what that line moves is the
 * amount. A fund transfer stays in one account and does not change the
 * accounts' balances.
 */
export function planTitheTransfer(
  funds: readonly Fund[],
  entries: readonly Entry[],
  meeting: Pick<Reconciliation, 'meetingDate'>,
  stored: Cents | null,
  accounts: readonly MoneyAccount[],
  /** What the closing records from the distribution (issue 165): a line of it may already move the tithe of tithes. */
  distribution: readonly PlannedEntry[] = [],
): { ok: true; amount: Cents; proposal: Cents; entry: PlannedEntry | null } | Rejection {
  const titheFund = funds.find((fund) => fund.kind === 'TITHE_OF_TITHES')?.id;
  const { amount, proposal } = titheTransferSummary(funds, entries, stored);
  // The money moved once: by the line of the distribution when it has any, as no closing moves it twice.
  const byLine = distribution
    .filter((entry) => entry.type === 'FUND_TRANSFER' && titheFund && entry.toFundId === titheFund)
    .reduce((total, entry) => total + entry.amount, 0n);
  if (byLine > 0n) return { ok: true, amount: byLine, proposal, entry: null };
  if (amount === 0n) return { ok: true, amount, proposal, entry: null };

  // The account is where the tithes are, even if it was deactivated since.
  const planned = planFundTransfer({ funds, accounts: accounts.map((account) => ({ ...account, active: true })) }, {
    date: meeting.meetingDate,
    concept: TRANSFER_CONCEPT,
    amount: (amount / 100n).toString(),
    fromFundId: generalFund(funds)?.id ?? '',
    toFundId: titheFund ?? '',
    accountId: mainAccount(pendingTithes(entries), accounts),
  });
  return planned.ok ? { ok: true, amount, proposal, entry: planned.entry } : planned;
}
