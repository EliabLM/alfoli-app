import type { DateRange } from './date-filters';
import type { QueryParams } from './query-filters';

export type AuditTopic = 'entries' | 'reconciliations' | 'funds' | 'members' | 'catalogs' | 'users';

export type AuditFilters = DateRange & { userId?: string; topics?: AuditTopic[] };

export const AUDIT_TOPICS: { id: AuditTopic; name: string; word: string; entities: readonly string[] }[] = [];

export function entitiesOf(topics: readonly AuditTopic[]): string[] {
  void topics;
  return [];
}

export function readAuditFilters(params: QueryParams): AuditFilters {
  void params;
  return {};
}

export function auditFiltersToQuery(filters: AuditFilters): string {
  void filters;
  return '';
}

export function offeredAuditFilters(filters: AuditFilters, people: readonly { id: string }[]): AuditFilters {
  void filters;
  void people;
  return {};
}
