import type { MoneyAccount } from './accounts';
import { fundLedgerPage, type FundLedgerPage, type FundLedgerPageRequest } from './fund-ledger-page';
import type { FundLedger } from './fund-ledger';
import type { Entry, Ledger, LedgerRow } from './ledger';
import { entryPosition, ledgerPageAt, type LedgerPage, type LedgerPageRequest } from './ledger-page';
import { clockLabel, dayLabel, localDate } from './time';

export type LedgerCopy = Omit<Ledger, 'rows'> & { revision: number; rows: LedgerRow[]; positions: Record<string, string> };

export type FundLedgerCopy = { book: FundLedger; sources: Pick<Entry, 'id' | 'date' | 'recordedAt'>[]; revision: number };

export function fundLedgerCopy(book: FundLedger, sources: readonly Pick<Entry, 'id' | 'date' | 'recordedAt'>[], revision: number): FundLedgerCopy {
  return { book, sources: sources.map(({ id, date, recordedAt }) => ({ id, date, recordedAt })), revision };
}

export function savedFundLedgerPage(copy: FundLedgerCopy, request: FundLedgerPageRequest = {}): FundLedgerPage {
  return fundLedgerPage(copy.book, copy.sources, request);
}

export function ledgerCopyPart(book: Ledger, entries: readonly Entry[], shown: readonly LedgerRow[], revision: number): LedgerCopy {
  const wanted = new Set(shown.map(({ id }) => id));
  const rows = book.rows.filter((row) => !row.reconciled || wanted.has(row.id));
  const kept = new Set(rows.map(({ id }) => id));
  const positions = Object.fromEntries(entries.filter(({ id }) => kept.has(id)).map((entry) => [entry.id, entryPosition(entry)]));
  return { byAccount: book.byAccount, total: book.total, relatedParty: book.relatedParty, revision, rows, positions };
}

export function mergeLedgerCopy(saved: LedgerCopy | null | undefined, incoming: LedgerCopy): LedgerCopy {
  if (!saved || saved.revision !== incoming.revision) return incoming;
  const positions = { ...saved.positions, ...incoming.positions };
  const byId = new Map([...saved.rows, ...incoming.rows].map((row) => [row.id, row]));
  const rows = [...byId.values()].sort((a, b) => (positions[a.id] < positions[b.id] ? -1 : positions[a.id] > positions[b.id] ? 1 : 0));
  return { ...incoming, rows, positions };
}

export function savedLedgerPage(copy: LedgerCopy, accounts: readonly MoneyAccount[], request: LedgerPageRequest = {}): LedgerPage {
  const { rows, byAccount, total, relatedParty, positions } = copy;
  return { ...ledgerPageAt({ rows, byAccount, total, relatedParty }, (id) => positions[id] ?? '', accounts, request), summary: null };
}

export function copyTimeLabel(savedAt: Date, now: Date): string {
  const day = localDate(savedAt);
  const when = day === localDate(now) ? 'de hoy' : `del ${dayLabel(day)}`;
  return `Copia guardada ${when}, ${clockLabel(savedAt)}`;
}
