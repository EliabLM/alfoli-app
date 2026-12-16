import type { DateRange } from '@/domain/date-filters';
import type { Page } from '@/domain/pagination';
import { closingSummary } from '@/domain/reconciliation';
import { dayLabel } from '@/domain/time';
import type { ClosedReconciliation } from '@/server/treasury';

export type ClosedItem = { id: string; name: string; meeting: string; movements: number; how: { text: string; warns: boolean } };

export type ClosedBook = { page: Page<ClosedItem>; query: string; revision: number; filters: DateRange };

export function toClosedItem(reconciliation: ClosedReconciliation): ClosedItem {
  return {
    id: reconciliation.id,
    name: reconciliation.title,
    meeting: dayLabel(reconciliation.meetingDate),
    movements: reconciliation.entryCount,
    how: closingSummary(reconciliation.differences),
  };
}
