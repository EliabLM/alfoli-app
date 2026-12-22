import type { Entry } from '@/domain/ledger';
import type { Member } from '@/domain/members';
import { filtersToQuery, readFilters } from '@/domain/ledger-filters';
import { savedLedgerPage } from '@/domain/saved-copy';
import { bookWithUnsent } from '@/domain/unsent';
import { asFund } from '../libro/entry-form';
import type { LedgerBook } from '../libro/load-book';
import type { PagesRequest } from '../use-pages';
import { readSavedCopy, type SavedLedger } from './saved-copy-store';

export const NO_SAVED_LEDGER = 'Este dispositivo no guardó el Libro.';

export function savedLedgerBook(ledger: SavedLedger, unsent: readonly Entry[], { query, after, size, showing }: PagesRequest, waiting: readonly Member[] = []): LedgerBook {
  const filters = readFilters(new URLSearchParams(query));
  const catalogs = { funds: ledger.funds.map(asFund), accounts: ledger.book.accounts, members: [...ledger.members, ...waiting.filter(({ id }) => !ledger.members.some((member) => member.id === id))] };
  const book = bookWithUnsent(ledger.book, unsent, catalogs);
  const { overdrawnAccounts, accounts, titheTotals, revision } = book;
  return { ...savedLedgerPage(book, accounts, { filters, after, size, showing }), overdrawnAccounts, accounts, titheTotals, revision, query: filtersToQuery(filters) };
}

export async function loadSavedLedger(unsent: readonly Entry[], request: PagesRequest, waiting: readonly Member[] = []): Promise<LedgerBook> {
  const ledger = (await readSavedCopy())?.ledger;
  if (!ledger) throw new Error(NO_SAVED_LEDGER);
  return savedLedgerBook(ledger, unsent, request, waiting);
}
