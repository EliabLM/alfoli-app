import type { EntryStatus, FilterOptions, LedgerFilters } from '@/domain/ledger-filters';
import type { Filter } from '../filter-bar';
import type { Noun } from '../load-more';

const STATUS_LABEL: Record<EntryStatus, string> = { PENDING: 'Pendientes', RECONCILED: 'Conciliados' };

export const MOVEMENTS: Noun = ['movimiento', 'movimientos'];

export function ledgerFilterFields(options: FilterOptions, filters: LedgerFilters, onChange: (filters: LedgerFilters) => void): Filter[] {
  const named = (items: FilterOptions['ministries']) => items.map((item) => ({ value: item.id, label: item.name }));
  const field = (key: keyof LedgerFilters, label: string, all: string, choices: { value: string; label: string }[]): Filter => ({
    key,
    label,
    type: 'options',
    options: choices,
    selected: filters[key] ? [filters[key]] : [],
    sheet: 'select',
    all,
    onChange: ([next]) => onChange({ ...filters, [key]: next }),
  });
  return [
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
