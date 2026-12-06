/**
 * Warnings (avisos) of an expense (spec #1, stories 33 and 34). Pure: no
 * database or framework. A warning informs the treasurer and never blocks:
 * the expense is saved anyway.
 */

import type { CatalogItem } from './catalog';
import type { Fund } from './funds';
import { fundBalances, type Entry, type NewEntry } from './ledger';
import { formatPesos, type Cents } from './money';

export type WarningCode =
  | 'RESTRICTED_FUND_NEGATIVE'
  | 'PRAISE_NOT_FROM_TITHE_OF_TITHES'
  | 'TITHE_OF_TITHES_NOT_FOR_PRAISE';

export type Warning = { code: WarningCode; message: string };

/** The ministry of the praise team is told by its name: the catalog has no kind for it. */
const PRAISE_MINISTRY = 'alabanzas';

const normalize = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('es');

const isPraise = (ministry: CatalogItem) => normalize(ministry.name) === PRAISE_MINISTRY;

/** The warnings of an expense about to be saved; any other entry has none. */
export function expenseWarnings(
  book: { funds: readonly Fund[]; ministries: readonly CatalogItem[]; entries: readonly Entry[] },
  entry: NewEntry,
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
        message: `El Diezmo de diezmos se usa para el ministerio «Alabanzas» y este gasto es de «${ministry.name}».`,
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
