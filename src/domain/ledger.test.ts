import { describe, expect, it } from 'vitest';
import type { Fund } from './funds';
import { ledger, planIncome, type Entry } from './ledger';

const fund = (id: string, name: string, extra: Partial<Fund> = {}): Fund => ({
  id,
  name,
  kind: 'REGULAR',
  active: true,
  restricted: false,
  ...extra,
});

const titheOfTithes = fund('f-dd', 'Diezmo de diezmos', { kind: 'TITHE_OF_TITHES' });
const offerings = fund('f-of', 'Ofrendas');
const building = fund('f-pt', 'Protemplo');
const closed = fund('f-cl', 'Fondo viejo', { active: false });
const funds = [titheOfTithes, offerings, building, closed];

const valid = { date: '2026-12-06', concept: 'Ofrenda culto dominical', amount: '150.000', fundId: 'f-of', channel: 'CASH' };

describe('planIncome', () => {
  it('plans an income with its real date, the concept cleaned up and the exact amount', () => {
    expect(planIncome(funds, { ...valid, concept: '  Ofrenda   culto dominical ' })).toEqual({
      ok: true,
      entry: {
        type: 'INCOME',
        date: '2026-12-06',
        concept: 'Ofrenda culto dominical',
        amount: 15_000_000n,
        fundId: 'f-of',
        channel: 'CASH',
      },
    });
  });

  it('takes a transfer as well as cash', () => {
    expect(planIncome(funds, { ...valid, channel: 'TRANSFER' })).toMatchObject({ ok: true, entry: { channel: 'TRANSFER' } });
  });

  it('takes a date of a fortnight already past (story 39)', () => {
    expect(planIncome(funds, { ...valid, date: '2026-01-31' })).toMatchObject({ ok: true, entry: { date: '2026-01-31' } });
  });

  it('rejects a missing or impossible date', () => {
    for (const date of ['', '2026-02-30', '06/12/2026', '2026-13-01']) {
      expect(planIncome(funds, { ...valid, date })).toEqual({ ok: false, errors: ['La fecha no es válida.'] });
    }
  });

  it('rejects a missing concept or one longer than 200 characters', () => {
    expect(planIncome(funds, { ...valid, concept: '   ' })).toEqual({ ok: false, errors: ['Falta el concepto.'] });
    expect(planIncome(funds, { ...valid, concept: 'x'.repeat(201) })).toEqual({
      ok: false,
      errors: ['El concepto debe tener como máximo 200 caracteres.'],
    });
  });

  it('rejects an amount that is not whole pesos', () => {
    expect(planIncome(funds, { ...valid, amount: '150,5' })).toEqual({
      ok: false,
      errors: ['El monto debe ser en pesos enteros, como 150.000.'],
    });
  });

  it('rejects a fund that does not exist, such as one of another church', () => {
    expect(planIncome(funds, { ...valid, fundId: 'f-otra-iglesia' })).toEqual({
      ok: false,
      errors: ['El fondo no existe.'],
    });
  });

  it('rejects an inactive fund', () => {
    expect(planIncome(funds, { ...valid, fundId: 'f-cl' })).toEqual({
      ok: false,
      errors: ['El fondo «Fondo viejo» está inactivo: actívalo o elige otro.'],
    });
  });

  it('rejects a channel other than cash or transfer', () => {
    expect(planIncome(funds, { ...valid, channel: 'CHEQUE' })).toEqual({
      ok: false,
      errors: ['Elige el medio: efectivo o transferencia.'],
    });
  });

  it('reports every problem at once', () => {
    expect(planIncome(funds, { date: '', concept: '', amount: '', fundId: '', channel: '' })).toEqual({
      ok: false,
      errors: [
        'La fecha no es válida.',
        'Falta el concepto.',
        'Falta el monto.',
        'El fondo no existe.',
        'Elige el medio: efectivo o transferencia.',
      ],
    });
  });
});

let order = 0;
const income = (date: string, amount: bigint, fundId: string, channel: Entry['channel'], concept = 'Ingreso'): Entry => ({
  id: `e-${++order}`,
  type: 'INCOME',
  date,
  concept,
  amount,
  fundId,
  channel,
  recordedAt: new Date(Date.UTC(2026, 11, 10, 0, 0, order)),
});

describe('ledger', () => {
  it('is empty, with every active fund and both channels at zero, before the first entry', () => {
    expect(ledger(funds, [])).toEqual({
      rows: [],
      byFund: [
        { fundId: 'f-dd', name: 'Diezmo de diezmos', balance: 0n },
        { fundId: 'f-of', name: 'Ofrendas', balance: 0n },
        { fundId: 'f-pt', name: 'Protemplo', balance: 0n },
      ],
      byChannel: [
        { channel: 'CASH', balance: 0n },
        { channel: 'TRANSFER', balance: 0n },
      ],
      total: 0n,
    });
  });

  it('adds each income to its fund and its channel', () => {
    const entries = [
      income('2026-12-06', 15_000_000n, 'f-of', 'CASH'),
      income('2026-12-07', 8_000_000n, 'f-of', 'TRANSFER'),
      income('2026-12-07', 20_000_000n, 'f-pt', 'TRANSFER'),
      income('2026-12-08', 5_000_050n, 'f-pt', 'CASH'),
    ];

    const { byFund, byChannel, total } = ledger(funds, entries);

    expect(byFund).toEqual([
      { fundId: 'f-dd', name: 'Diezmo de diezmos', balance: 0n },
      { fundId: 'f-of', name: 'Ofrendas', balance: 23_000_000n },
      { fundId: 'f-pt', name: 'Protemplo', balance: 25_000_050n },
    ]);
    expect(byChannel).toEqual([
      { channel: 'CASH', balance: 20_000_050n },
      { channel: 'TRANSFER', balance: 28_000_000n },
    ]);
    expect(total).toBe(48_000_050n);
  });

  it('lists the entries by real date, then in the order they were recorded, with the running balance', () => {
    const late = income('2026-12-07', 8_000_000n, 'f-of', 'TRANSFER', 'Transferencia ofrenda');
    const first = income('2026-12-07', 1_000_000n, 'f-pt', 'CASH', 'Ofrenda protemplo');
    const forgotten = income('2026-11-29', 15_000_000n, 'f-of', 'CASH', 'Ofrenda olvidada');

    expect(ledger(funds, [late, first, forgotten]).rows).toEqual([
      {
        id: forgotten.id,
        date: '2026-11-29',
        concept: 'Ofrenda olvidada',
        fundName: 'Ofrendas',
        channel: 'CASH',
        income: 15_000_000n,
        expense: null,
        balance: 15_000_000n,
      },
      {
        id: late.id,
        date: '2026-12-07',
        concept: 'Transferencia ofrenda',
        fundName: 'Ofrendas',
        channel: 'TRANSFER',
        income: 8_000_000n,
        expense: null,
        balance: 23_000_000n,
      },
      {
        id: first.id,
        date: '2026-12-07',
        concept: 'Ofrenda protemplo',
        fundName: 'Protemplo',
        channel: 'CASH',
        income: 1_000_000n,
        expense: null,
        balance: 24_000_000n,
      },
    ]);
  });

  it('keeps showing an inactive fund while it holds money', () => {
    const { byFund, rows } = ledger(funds, [income('2026-12-01', 300_000n, 'f-cl', 'CASH')]);

    expect(byFund).toContainEqual({ fundId: 'f-cl', name: 'Fondo viejo', balance: 300_000n });
    expect(rows[0].fundName).toBe('Fondo viejo');
  });
});
