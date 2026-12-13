import type { QueryParams } from './query-filters';

export type MemberStatus = 'ACTIVE' | 'INACTIVE';

export type MemberFilters = { search?: string; status?: MemberStatus };

export function readMemberFilters(_params: QueryParams): MemberFilters {
  return {};
}

export function memberFiltersToQuery(_filters: MemberFilters): string {
  return '';
}
