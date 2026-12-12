import type { Entry } from './ledger';

export function entryPosition(_entry: Pick<Entry, 'id' | 'date' | 'recordedAt'>): string {
  return '';
}
