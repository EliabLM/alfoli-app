import { activeRange, dateRangeQuery, readDateRange, type DateRange } from './date-filters';
import type { FundLedgerRow } from './fund-ledger';
import { onlySet, queryOf, type QueryParams } from './query-filters';

export type FundSide = 'IN' | 'OUT';

export type FundLedgerFilters = DateRange & { sides?: FundSide[] };

export const FUND_SIDES: { id: FundSide; word: string; label: string }[] = [
  { id: 'IN', word: 'entra', label: 'Entra' },
  { id: 'OUT', word: 'sale', label: 'Sale' },
];

export function fundSide(row: Pick<FundLedgerRow, 'in' | 'reversal'>): FundSide {
  return (row.in !== null) === (row.reversal === null) ? 'IN' : 'OUT';
}

export function filterFundRows(rows: readonly FundLedgerRow[], filters: FundLedgerFilters): FundLedgerRow[] {
  const { from, to } = activeRange(filters);
  const { sides } = filters;
  return rows.filter(
    (row) => (!from || row.date >= from) && (!to || row.date <= to) && (!sides?.length || sides.includes(fundSide(row))),
  );
}

export function fundFiltersToQuery(filters: FundLedgerFilters): string {
  return queryOf({
    ...dateRangeQuery(filters),
    sentido: FUND_SIDES.filter((side) => filters.sides?.includes(side.id))
      .map((side) => side.word)
      .join(','),
  });
}

export function readFundFilters(params: QueryParams): FundLedgerFilters {
  const words = params.get('sentido')?.split(',') ?? [];
  const sides = FUND_SIDES.filter((side) => words.includes(side.word)).map((side) => side.id);
  return onlySet({ ...readDateRange(params), sides: sides.length ? sides : undefined });
}
