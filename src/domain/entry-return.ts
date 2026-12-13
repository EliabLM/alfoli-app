import { fundFiltersToQuery, readFundFilters, type FundLedgerFilters } from './fund-ledger-filters';
import type { Fund } from './funds';
import { filtersToQuery, readFilters } from './ledger-filters';
import { offered, queryOf, withQuery, type QueryParams } from './query-filters';

export function fundEntryQuery(fundId: string, filters: FundLedgerFilters): string {
  return [queryOf({ fondo: fundId }), fundFiltersToQuery(filters)].filter(Boolean).join('&');
}

export function entryReturnPath(params: QueryParams, funds: readonly Pick<Fund, 'id' | 'kind'>[], entryFundId?: string): string {
  if (params.get('volver') === 'conciliacion') return '/conciliacion';
  const setAside = funds.filter((fund) => fund.kind !== 'GENERAL');
  const fundId = offered(setAside, params.get('fondo')) ?? offered(setAside, entryFundId);
  return fundId
    ? withQuery(`/fondos/${fundId}`, fundFiltersToQuery(readFundFilters(params)))
    : withQuery('/libro', filtersToQuery(readFilters(params)));
}
