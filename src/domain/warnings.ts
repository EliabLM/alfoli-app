/**
 * Warnings (avisos) of an account left below zero (spec 155, story 18). Pure:
 * no database or framework. A warning informs the treasurer and never blocks:
 * the entry is saved anyway. An account holds the money of the fund General
 * only (issue 173): the expenses leave it, and the money of the set-aside
 * funds is kept apart. Their outflows have their own warning (./fund-ledger.ts).
 */

import type { MoneyAccount } from './accounts';
import type { Fund } from './funds';
import { accountBalances, generalFund, type Entry, type PlannedEntry } from './ledger';
import { formatPesos, type Cents } from './money';

/** FUND_NEGATIVE: an outflow that leaves its set-aside fund below zero (issue 170). */
export type WarningCode = 'ACCOUNT_NEGATIVE' | 'FUND_NEGATIVE';

export type Warning = { code: WarningCode; message: string };

/** Entries that take money out of an account: the expense, and the transfer between accounts out of its origin. */
type Outflow = 'EXPENSE' | 'ACCOUNT_TRANSFER';

/**
 * What the treasurer reads when money leaves an account that does not hold
 * it, with the words of the Design: before saving in the form, and after
 * saving. Null when the account ends at zero or above.
 */
export function outflowWarning(type: Outflow, accountName: string, after: Cents): string | null {
  if (after >= 0n) return null;
  return type === 'EXPENSE'
    ? `Este gasto deja «${accountName}» en ${formatPesos(after)}. Revise que la plata salió de esa cuenta.`
    : `Este traslado deja «${accountName}» en ${formatPesos(after)}.`;
}

/** The warning of an expense or a transfer between accounts that leaves its account below zero; none for the rest. */
export function accountWarnings(
  book: { funds: readonly Fund[]; accounts: readonly MoneyAccount[]; entries: readonly Entry[] },
  entry: PlannedEntry,
): Warning[] {
  if (entry.type !== 'EXPENSE' && entry.type !== 'ACCOUNT_TRANSFER') return [];
  const general = generalFund(book.funds)?.id;
  // An old entry of a set-aside fund, corrected, takes nothing from the accounts of the General.
  if (general !== undefined && entry.fundId !== general) return [];
  const account = book.accounts.find((candidate) => candidate.id === entry.accountId);
  if (!account) return [];
  const after = (accountBalances(book.entries, general).get(account.id) ?? 0n) - entry.amount;
  const message = outflowWarning(entry.type, account.name, after);
  return message ? [{ code: 'ACCOUNT_NEGATIVE', message }] : [];
}

/** The accounts below zero with the money of the fund General, in the order of the catalog, which the ledger shows in red. */
export function overdrawnAccounts(funds: readonly Fund[], accounts: readonly MoneyAccount[], entries: readonly Entry[]): string[] {
  const balances = accountBalances(entries, generalFund(funds)?.id);
  return accounts.filter((account) => (balances.get(account.id) ?? 0n) < 0n).map((account) => account.id);
}
