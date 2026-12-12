import type { Entry } from './ledger';

export function entryPosition({ date, recordedAt, id }: Pick<Entry, 'id' | 'date' | 'recordedAt'>): string {
  return `${date} ${recordedAt.toISOString()} ${id}`;
}
