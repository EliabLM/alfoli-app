/**
 * The filters of the book (spec #1, story 31). Pure: they say which rows of
 * the ledger pass. A row keeps the balance of the whole book, so filtering
 * never changes a figure.
 */

import type { Channel, LedgerRow } from './ledger';

export type EntryStatus = 'PENDING' | 'RECONCILED';

/** A missing filter lets everything through; the ones given must all pass. */
export type LedgerFilters = {
  fundId?: string;
  ministryId?: string;
  lineItemId?: string;
  channel?: Channel;
  memberId?: string;
  status?: EntryStatus;
};

/** A transfer belongs to the two funds, or the two channels, it moves money between. */
export function filterRows(rows: readonly LedgerRow[], filters: LedgerFilters): LedgerRow[] {
  const { fundId, ministryId, lineItemId, channel, memberId, status } = filters;
  return rows.filter(
    (row) =>
      (!fundId || row.fundId === fundId || row.toFundId === fundId) &&
      (!ministryId || row.ministryId === ministryId) &&
      (!lineItemId || row.lineItemId === lineItemId) &&
      (!channel || row.channel === channel || row.transfer?.toChannel === channel) &&
      (!memberId || row.memberId === memberId) &&
      (!status || row.reconciled === (status === 'RECONCILED')),
  );
}
