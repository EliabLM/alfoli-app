import { onlySet, queryOf, wordFrom, type QueryParams } from './query-filters';

export type MemberStatus = 'ACTIVE' | 'INACTIVE';

export type MemberFilters = { search?: string; status?: MemberStatus };

const STATUS_PARAM: Record<MemberStatus, string> = { ACTIVE: 'activos', INACTIVE: 'desactivados' };

export function readMemberFilters(params: QueryParams): MemberFilters {
  return onlySet({ search: params.get('buscar') ?? undefined, status: wordFrom(params, 'estado', STATUS_PARAM) });
}

export function memberFiltersToQuery({ search, status }: MemberFilters): string {
  return queryOf({ buscar: search, estado: status && STATUS_PARAM[status] });
}
