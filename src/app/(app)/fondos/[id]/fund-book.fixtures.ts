import type { FundLedgerRow } from '@/domain/fund-ledger';
import type { FundBook } from './load-fund-book';

export const fundBook = (
  rows: FundLedgerRow[],
  { total = rows.length, nextCursor = null, ...over }: Partial<FundBook> & { total?: number; nextCursor?: string | null } = {},
): FundBook => ({
  page: { rows, total, nextCursor },
  movementCount: rows.length,
  balance: 6_000_000n,
  negative: false,
  filters: {},
  query: '',
  revision: 1,
  ...over,
});
