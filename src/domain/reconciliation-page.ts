import type { DateRange } from './date-filters';
import type { Page, PageRequest } from './pagination';
import type { Reconciliation } from './reconciliation';

export type ClosedPageRequest = PageRequest & { filters?: DateRange };

export function closedPage<T extends Reconciliation>(reconciliations: readonly T[], request: ClosedPageRequest = {}): Page<T> {
  return { rows: [], total: reconciliations.length * 0, nextCursor: request.after ?? null };
}
