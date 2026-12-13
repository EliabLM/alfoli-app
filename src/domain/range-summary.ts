import { activeRange } from './date-filters';
import type { LedgerRow } from './ledger';
import { accountNet, filterRows, type LedgerFilters } from './ledger-filters';
import type { Cents } from './money';

export type RangeSummary = { income: Cents; expense: Cents; balances: { before: Cents; after: Cents } | null };

const movedIn = (row: LedgerRow, accountId: string | undefined): Cents => {
  if (!accountId) return row.net;
  if (row.transfer?.toAccountId) return accountNet(row, accountId);
  return row.accountId === accountId ? row.net : 0n;
};

export function rangeSummary(rows: readonly LedgerRow[], filters: LedgerFilters): RangeSummary | null {
  const { from, to } = activeRange(filters);
  if (!from && !to) return null;
  const { kinds, ministryId, lineItemId, accountId, memberId, status } = filters;
  const partial = Boolean(kinds?.length || ministryId || lineItemId || memberId || status);

  let before = 0n;
  let income = 0n;
  let expense = 0n;
  let inRange = 0;
  for (const row of filterRows(rows, { ...filters, from: undefined, to: undefined })) {
    if (to && row.date > to) continue;
    const moved = movedIn(row, accountId);
    const started = !from || row.date >= from;
    if (started) inRange += 1;
    if (!started || row.type === 'OPENING_BALANCE') before += moved;
    else if (moved > 0n) income += moved;
    else expense -= moved;
  }

  if (!partial) return { income, expense, balances: { before, after: before + income - expense } };
  return inRange > 0 ? { income, expense, balances: null } : null;
}
