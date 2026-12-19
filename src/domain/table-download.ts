import type { Cell, Column } from './church-export';
import type { LedgerRow } from './ledger';
import type { FilterOptions, LedgerFilters } from './ledger-filters';
import type { Cents } from './money';

export const DOWNLOAD_LIMIT = 5_000;

export type DownloadTable = 'LEDGER';

export type Destination = 'EXCEL';

export type DownloadContext = {
  church: { name: string; nit: string | null; city: string | null };
  author: { name: string; role: 'TREASURER' | 'PASTOR' };
  at: Date;
};

export type LedgerDownload = { table: 'LEDGER'; rows: readonly LedgerRow[]; filters: LedgerFilters; options: FilterOptions; fundId?: string };

export type DownloadRequest = LedgerDownload;

export type TableSheet = {
  fileName: string;
  heading: string[];
  columns: readonly Column[];
  rows: Cell[][];
  totals: Cell[];
  sums: { income: Cents; expense: Cents; net: Cents };
  count: number;
};

export type TableDownload = { ok: true; sheet: TableSheet } | { ok: false; error: string };

export function filtersInWords(_filters: LedgerFilters, _options: FilterOptions): string {
  return '';
}

export function tableSheet(_request: DownloadRequest, _destination: Destination, _context: DownloadContext): TableDownload {
  return { ok: false, error: '' };
}

export function downloadSnapshot(_request: DownloadRequest): Record<string, unknown> {
  return {};
}
