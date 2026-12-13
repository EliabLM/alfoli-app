import { touchesFortnight, type DateRange } from './date-filters';
import { pageOf, type Page, type PageRequest } from './pagination';
import type { Reconciliation } from './reconciliation';

export type ClosedPageRequest = PageRequest & { filters?: DateRange };

const closedPosition = ({ closedAt, openedAt, id }: Reconciliation) => `${closedAt!.toISOString()} ${openedAt.toISOString()} ${id}`;

export function closedPage<T extends Reconciliation>(
  reconciliations: readonly T[],
  { filters = {}, after, size }: ClosedPageRequest = {},
): Page<T> {
  const shown = reconciliations
    .filter((reconciliation) => reconciliation.status === 'CLOSED' && touchesFortnight(filters, reconciliation.fortnight))
    .sort((a, b) => (closedPosition(a) < closedPosition(b) ? 1 : -1));
  return pageOf(shown, closedPosition, { after, size });
}
