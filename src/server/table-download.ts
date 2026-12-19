import type { LedgerFilters } from '@/domain/ledger-filters';
import type { Db } from './db';
import type { DownloadFile } from './download';

export function downloadLedger(_db: Db, _userId: string, _filters: LedgerFilters, _now = new Date()): Promise<DownloadFile> {
  return Promise.reject(new Error('Sin hacer'));
}
