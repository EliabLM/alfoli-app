import type { LedgerRow } from './ledger';

export type EntryKind = 'TITHE' | 'ANONYMOUS_TITHE' | 'OFFERING' | 'EXPENSE' | 'ACCOUNT_TRANSFER' | 'FUND_TRANSFER' | 'REVERSAL';

export const ENTRY_KINDS: { id: EntryKind; name: string; word: string }[] = [
  { id: 'TITHE', name: 'Diezmo', word: 'diezmo' },
  { id: 'ANONYMOUS_TITHE', name: 'Diezmo anónimo', word: 'diezmo-anonimo' },
  { id: 'OFFERING', name: 'Ofrenda', word: 'ofrenda' },
  { id: 'EXPENSE', name: 'Gasto', word: 'gasto' },
  { id: 'ACCOUNT_TRANSFER', name: 'Traslado entre cuentas', word: 'traslado-cuentas' },
  { id: 'FUND_TRANSFER', name: 'Traslado a un fondo', word: 'traslado-fondo' },
  { id: 'REVERSAL', name: 'Anulación', word: 'anulacion' },
];

export function entryKind({ type, incomeClass, anonymous }: Pick<LedgerRow, 'type' | 'incomeClass' | 'anonymous'>): EntryKind | null {
  switch (type) {
    case 'OPENING_BALANCE':
      return null;
    case 'INCOME':
      if (incomeClass === 'TITHE') return anonymous ? 'ANONYMOUS_TITHE' : 'TITHE';
      return incomeClass ?? null;
    default:
      return type;
  }
}
