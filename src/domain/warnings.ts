/**
 * Warnings (avisos) of an expense (spec #1, stories 33 and 34) and of an
 * account left below zero (spec 155, story 18). Pure: no database or
 * framework. A warning informs the treasurer and never blocks: the entry is
 * saved anyway.
 */

import type { MoneyAccount } from './accounts';
import type { CatalogItem } from './catalog';
import type { Fund } from './funds';
import { accountBalances, fundBalances, type Entry, type PlannedEntry } from './ledger';
import { formatPesos, type Cents } from './money';

export type WarningCode =
  | 'RESTRICTED_FUND_NEGATIVE'
  | 'ACCOUNT_NEGATIVE'
  | 'PRAISE_NOT_FROM_TITHE_OF_TITHES'
  | 'TITHE_OF_TITHES_NOT_FOR_PRAISE';

export type Warning = { code: WarningCode; message: string };

const isPraise = (ministry: CatalogItem) => ministry.kind === 'PRAISE';

/** The warnings of an expense about to be saved; any other entry has none. */
export function expenseWarnings(
  book: { funds: readonly Fund[]; ministries: readonly CatalogItem[]; entries: readonly Entry[] },
  entry: PlannedEntry,
): Warning[] {
  if (entry.type !== 'EXPENSE') return [];
  const fund = book.funds.find((candidate) => candidate.id === entry.fundId);
  if (!fund) return [];
  const ministry = book.ministries.find((candidate) => candidate.id === entry.ministryId);
  const warnings: Warning[] = [];

  if (fund.restricted) {
    const after = (fundBalances(book.entries).get(fund.id) ?? 0n) - entry.amount;
    if (after < 0n) {
      warnings.push({
        code: 'RESTRICTED_FUND_NEGATIVE',
        message: `El fondo restringido «${fund.name}» queda en negativo: ${formatPesos(after)}.`,
      });
    }
  }

  if (ministry) {
    const paidByTitheOfTithes = fund.kind === 'TITHE_OF_TITHES';
    if (isPraise(ministry) && !paidByTitheOfTithes) {
      warnings.push({
        code: 'PRAISE_NOT_FROM_TITHE_OF_TITHES',
        message: `El ministerio «${ministry.name}» se paga con el Diezmo de diezmos y este gasto sale de «${fund.name}».`,
      });
    } else if (paidByTitheOfTithes && !isPraise(ministry)) {
      warnings.push({
        code: 'TITHE_OF_TITHES_NOT_FOR_PRAISE',
        message: `El Diezmo de diezmos se usa para el ministerio «${book.ministries.find(isPraise)?.name ?? 'Alabanzas'}» y este gasto es de «${ministry.name}».`,
      });
    }
  }
  return warnings;
}

/** The restricted funds below zero, which the ledger shows in red. */
export function restrictedOverdrawn(funds: readonly Fund[], entries: readonly Entry[]): string[] {
  const balances: Map<string, Cents> = fundBalances(entries);
  return funds.filter((fund) => fund.restricted && (balances.get(fund.id) ?? 0n) < 0n).map((fund) => fund.id);
}

/** Entries that take money out of an account: the expense, and the transfer between accounts out of its origin. */
type Outflow = 'EXPENSE' | 'CHANNEL_TRANSFER';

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
  book: { accounts: readonly MoneyAccount[]; entries: readonly Entry[] },
  entry: PlannedEntry,
): Warning[] {
  if (entry.type !== 'EXPENSE' && entry.type !== 'CHANNEL_TRANSFER') return [];
  const account = book.accounts.find((candidate) => candidate.id === entry.accountId);
  if (!account) return [];
  const after = (accountBalances(book.entries).get(account.id) ?? 0n) - entry.amount;
  const message = outflowWarning(entry.type, account.name, after);
  return message ? [{ code: 'ACCOUNT_NEGATIVE', message }] : [];
}

/** The accounts below zero, in the order of the catalog, which the ledger shows in red. */
export function overdrawnAccounts(accounts: readonly MoneyAccount[], entries: readonly Entry[]): string[] {
  const balances = accountBalances(entries);
  return accounts.filter((account) => (balances.get(account.id) ?? 0n) < 0n).map((account) => account.id);
}
