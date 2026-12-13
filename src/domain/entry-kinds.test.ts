import { describe, expect, it } from 'vitest';
import { ENTRY_KINDS, entryKind } from './entry-kinds';

const row = (type: Parameters<typeof entryKind>[0]['type'], extra: Partial<Parameters<typeof entryKind>[0]> = {}) => ({
  type,
  anonymous: false,
  ...extra,
});

describe('entryKind', () => {
  it.each([
    ['a tithe', row('INCOME', { incomeClass: 'TITHE' }), 'TITHE'],
    ['an anonymous tithe', row('INCOME', { incomeClass: 'TITHE', anonymous: true }), 'ANONYMOUS_TITHE'],
    ['an offering', row('INCOME', { incomeClass: 'OFFERING' }), 'OFFERING'],
    ['an expense', row('EXPENSE'), 'EXPENSE'],
    ['a transfer between accounts', row('ACCOUNT_TRANSFER'), 'ACCOUNT_TRANSFER'],
    ['a transfer to a fund', row('FUND_TRANSFER'), 'FUND_TRANSFER'],
    ['the reversal of a tithe', row('REVERSAL', { incomeClass: 'TITHE', anonymous: true }), 'REVERSAL'],
    ['the reversal of an expense', row('REVERSAL'), 'REVERSAL'],
  ])('classifies %s', (_name, entry, kind) => {
    expect(entryKind(entry)).toBe(kind);
  });

  it('gives no kind to an opening balance nor to an income without class', () => {
    expect(entryKind(row('OPENING_BALANCE'))).toBeNull();
    expect(entryKind(row('INCOME'))).toBeNull();
  });

  it('offers the seven kinds, in the order of the design, with their words for the address', () => {
    expect(ENTRY_KINDS.map(({ id, name, word }) => [id, name, word])).toEqual([
      ['TITHE', 'Diezmo', 'diezmo'],
      ['ANONYMOUS_TITHE', 'Diezmo anónimo', 'diezmo-anonimo'],
      ['OFFERING', 'Ofrenda', 'ofrenda'],
      ['EXPENSE', 'Gasto', 'gasto'],
      ['ACCOUNT_TRANSFER', 'Traslado entre cuentas', 'traslado-cuentas'],
      ['FUND_TRANSFER', 'Traslado a un fondo', 'traslado-fondo'],
      ['REVERSAL', 'Anulación', 'anulacion'],
    ]);
  });
});
