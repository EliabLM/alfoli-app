import { ENTRY_KINDS } from '@/domain/entry-kinds';
import type { EntryStatus, FilterOptions, LedgerFilters } from '@/domain/ledger-filters';
import type { Filter } from '../filter-bar';
import type { Noun } from '../load-more';

const STATUS_LABEL: Record<EntryStatus, string> = { PENDING: 'Pendientes', RECONCILED: 'Conciliados' };

export const MOVEMENTS: Noun = ['movimiento', 'movimientos'];

export function ledgerFilterFields(
  options: FilterOptions,
  filters: LedgerFilters,
  onChange: (filters: LedgerFilters) => void,
  today: string,
): Filter[] {
  const named = (items: FilterOptions['ministries']) => items.map((item) => ({ value: item.id, label: item.name }));
  const field = (key: 'accountId' | 'ministryId' | 'lineItemId' | 'memberId' | 'status', label: string, all: string, choices: { value: string; label: string }[]): Filter => ({
    key,
    label,
    type: 'options',
    options: choices,
    selected: filters[key] ? [filters[key]] : [],
    sheet: 'select',
    all,
    onChange: ([next]) => onChange({ ...filters, [key]: next }),
  });
  const dates: Filter = {
    key: 'dates',
    label: 'Fechas',
    type: 'dates',
    range: { from: filters.from, to: filters.to },
    today,
    onChange: ({ from, to }) => onChange({ ...filters, from, to }),
  };
  const kinds: Filter = {
    key: 'kinds',
    label: 'Tipo',
    type: 'options',
    options: ENTRY_KINDS.map(({ id, name }) => ({ value: id, label: name })),
    selected: filters.kinds ?? [],
    multiple: true,
    sheet: 'chips',
    onChange: (next) => onChange({ ...filters, kinds: ENTRY_KINDS.map(({ id }) => id).filter((id) => next.includes(id)) }),
  };
  return [
    dates,
    kinds,
    field(
      'accountId',
      'Cuenta',
      'Todas las cuentas',
      options.accounts.map((account) => ({ value: account.id, label: account.active ? account.name : `${account.name} (desactivada)` })),
    ),
    field('ministryId', 'Ministerio', 'Todos los ministerios', named(options.ministries)),
    field('lineItemId', 'Rubro', 'Todos los rubros', named(options.lineItems)),
    field('memberId', 'Miembro', 'Todos los miembros', named(options.members)),
    field(
      'status',
      'Estado',
      'Pendientes y conciliados',
      (Object.keys(STATUS_LABEL) as EntryStatus[]).map((status) => ({ value: status, label: STATUS_LABEL[status] })),
    ),
  ];
}
