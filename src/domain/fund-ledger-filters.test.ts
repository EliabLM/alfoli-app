import { describe, expect, it } from 'vitest';
import { filterFundRows, fundFiltersToQuery, fundSide, readFundFilters } from './fund-ledger-filters';
import { fundLedger, type Outflow } from './fund-ledger';
import { planReversal, type Entry } from './ledger';

const FUND = 'f-dd';
const GENERAL = 'f-gn';

let clock = 0;
const at = () => new Date(Date.UTC(2026, 11, 1, 12, 0, clock++));

const entry = (id: string, extra: Partial<Entry>): Entry => ({
  id,
  type: 'EXPENSE',
  date: '2026-11-10',
  concept: id,
  amount: 1_000_000n,
  fundId: FUND,
  accountId: 'a-ef',
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: at(),
  reconciliationId: 'r-1',
  ...extra,
});

const outflow = (id: string, date: string): Outflow => ({ id, fundId: FUND, date, concept: id, amount: 500_000n, recordedAt: at() });

function reversalOf(original: Entry, date: string): Entry {
  const planned = planReversal([], original, { reason: 'Inventado', date });
  if (!planned.ok) throw new Error(planned.errors.join(' '));
  return { ...planned.entry, id: `anula-${original.id}`, recordedAt: at(), reconciliationId: null };
}

const transfer = entry('reparto', { type: 'FUND_TRANSFER', fundId: GENERAL, toFundId: FUND, amount: 9_000_000n });
const oldExpense = entry('gasto-viejo', {});
const oldTransfer = entry('traslado-viejo', { type: 'FUND_TRANSFER', toFundId: GENERAL });
const oldIncome = entry('ingreso-viejo', { type: 'INCOME', incomeClass: 'OFFERING' });

const book = fundLedger(
  { id: FUND },
  [transfer, oldExpense, oldTransfer, oldIncome, ...[transfer, oldExpense, oldTransfer, oldIncome].map((original) => reversalOf(original, '2026-12-05'))],
  [outflow('salida', '2026-12-02')],
  [],
  [{ ...outflow('inicial', '2026-10-31'), amount: 3_000_000n }],
);

const ids = (rows: readonly { id: string }[]) => rows.map((row) => row.id).sort();

describe('de qué lado cae cada movimiento del libro del fondo (issue 262)', () => {
  it('entra el saldo inicial y el traslado del reparto, y sale cada salida y lo viejo que salió', () => {
    const side = new Map(book.rows.map((row) => [row.id, fundSide(row)]));

    expect(['inicial', 'reparto', 'ingreso-viejo'].map((id) => side.get(id))).toEqual(['IN', 'IN', 'IN']);
    expect(['salida', 'gasto-viejo', 'traslado-viejo'].map((id) => side.get(id))).toEqual(['OUT', 'OUT', 'OUT']);
  });

  it('cada anulación cae del lado de lo que anula, aunque su plata vaya al contrario', () => {
    const rows = new Map(book.rows.map((row) => [row.id, row]));

    for (const id of ['gasto-viejo', 'traslado-viejo']) {
      expect(rows.get(`anula-${id}`)!.in).not.toBeNull();
      expect(fundSide(rows.get(`anula-${id}`)!)).toBe('OUT');
    }
    for (const id of ['reparto', 'ingreso-viejo']) {
      expect(rows.get(`anula-${id}`)!.out).not.toBeNull();
      expect(fundSide(rows.get(`anula-${id}`)!)).toBe('IN');
    }
  });
});

describe('filtrar el libro del fondo (issue 262)', () => {
  it('por un lado deja sus movimientos con sus anulaciones', () => {
    expect(ids(filterFundRows(book.rows, { sides: ['OUT'] }))).toEqual(
      ['anula-gasto-viejo', 'anula-traslado-viejo', 'gasto-viejo', 'salida', 'traslado-viejo'],
    );
  });

  it('con los dos lados, o con ninguno, salen todos', () => {
    expect(filterFundRows(book.rows, { sides: ['IN', 'OUT'] })).toEqual(book.rows);
    expect(filterFundRows(book.rows, {})).toEqual(book.rows);
  });

  it('por fechas toma las de cada movimiento, incluidos los extremos, sin tocar su saldo', () => {
    expect(filterFundRows(book.rows, { from: '2026-10-31', to: '2026-10-31' }).map((row) => [row.id, row.balance])).toEqual([
      ['inicial', 3_000_000n],
    ]);
    expect(filterFundRows(book.rows, { from: '2026-12-02', sides: ['OUT'] }).map((row) => row.id).sort()).toEqual([
      'anula-gasto-viejo',
      'anula-traslado-viejo',
      'salida',
    ]);
  });

  it('con Desde después de Hasta no filtra por fechas', () => {
    expect(filterFundRows(book.rows, { from: '2026-12-31', to: '2026-01-01' })).toEqual(book.rows);
  });
});

describe('los filtros del libro del fondo en la dirección (issue 262)', () => {
  it('se escriben y se leen igual', () => {
    const filters = { from: '2026-11-01', to: '2026-11-30', sides: ['IN' as const, 'OUT' as const] };

    expect(fundFiltersToQuery(filters)).toBe('desde=2026-11-01&hasta=2026-11-30&sentido=entra%2Csale');
    expect(readFundFilters(new URLSearchParams(fundFiltersToQuery(filters)))).toEqual(filters);
  });

  it('ignora lo que no reconoce', () => {
    expect(readFundFilters(new URLSearchParams('desde=ayer&sentido=sale,otra'))).toEqual({ sides: ['OUT'] });
    expect(readFundFilters(new URLSearchParams('sentido=otra'))).toEqual({});
    expect(fundFiltersToQuery({})).toBe('');
  });
});
