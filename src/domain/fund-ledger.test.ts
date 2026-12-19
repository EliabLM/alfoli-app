import { beforeEach, describe, expect, it } from 'vitest';
import type { Fund } from './funds';
import { fundBalances, planReversal, type Entry } from './ledger';
import {
  deactivatedRejection,
  fundLedger,
  fundsOverview,
  isSetAside,
  lastMovementText,
  outflowInput,
  outflowWarnings,
  planOutflow,
  planOutflowEdit,
  repeatOutflow,
  type FundLedger,
  type Outflow,
} from './fund-ledger';

const fund = (id: string, name: string, extra: Partial<Fund> = {}): Fund => ({
  id,
  name,
  kind: 'REGULAR',
  active: true,
  restricted: false,
  ...extra,
});

const general = fund('f-gn', 'General', { kind: 'GENERAL' });
const titheOfTithes = fund('f-dd', 'Diezmo de diezmos', { kind: 'TITHE_OF_TITHES' });
const building = fund('f-pt', 'Protemplo');
const retired = fund('f-rt', 'Diezmos', { kind: 'RETIRED', active: false });
const closed = fund('f-cl', 'Fondo viejo', { active: false });

let clock = 0;
const at = () => new Date(Date.UTC(2026, 11, 1, 12, 0, clock++));

const entry = (id: string, extra: Partial<Entry>): Entry => ({
  id,
  type: 'EXPENSE',
  date: '2026-12-01',
  concept: id,
  amount: 0n,
  fundId: titheOfTithes.id,
  accountId: 'a-ef',
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: at(),
  reconciliationId: null,
  ...extra,
});

const outflow = (id: string, extra: Partial<Outflow>): Outflow => ({
  id,
  fundId: titheOfTithes.id,
  date: '2026-12-01',
  concept: id,
  amount: 0n,
  recordedAt: at(),
  ...extra,
});

const reconciliations = [
  { id: 'r-0', title: 'Saldos iniciales', opening: true },
  { id: 'r-1', title: 'Quincena del 15-nov-2026', opening: false },
  { id: 'r-2', title: 'Quincena del 30-nov-2026', opening: false },
];

const opening = entry('e-opening', { type: 'OPENING_BALANCE', date: '2026-10-31', concept: 'Saldo inicial', amount: 30_000_000n, reconciliationId: 'r-0' });
const firstTransfer = entry('e-t1', {
  type: 'FUND_TRANSFER',
  date: '2026-11-19',
  concept: 'Diezmo de diezmos',
  amount: 14_400_000n,
  fundId: general.id,
  toFundId: titheOfTithes.id,
  reconciliationId: 'r-1',
});
const oldExpense = entry('e-old', {
  type: 'EXPENSE',
  date: '2026-11-20',
  concept: 'Pago al baterista',
  amount: 10_000_000n,
  ministryId: 'm-al',
  reconciliationId: 'r-2',
});
const secondTransfer = entry('e-t2', {
  type: 'FUND_TRANSFER',
  date: '2026-12-04',
  concept: 'Diezmo de diezmos',
  amount: 12_000_000n,
  fundId: general.id,
  toFundId: titheOfTithes.id,
  reconciliationId: 'r-2',
});
const reversal = entry('e-rev', {
  type: 'REVERSAL',
  date: '2026-12-05',
  concept: 'Anulación: Pago al baterista',
  amount: 10_000_000n,
  ministryId: 'm-al',
  reversesId: oldExpense.id,
  reversedType: 'EXPENSE',
  reversalReason: 'Se registró en el fondo equivocado',
});
const leader = outflow('o-leader', { date: '2026-12-05', concept: 'Líder de alabanza: Ana Gómez', amount: 15_000_000n });
const drummer = outflow('o-drummer', { date: '2026-12-06', concept: 'Baterista: Luis Pérez', amount: 8_000_000n });

const offering = entry('e-offering', { type: 'INCOME', concept: 'Ofrenda', amount: 50_000_000n, fundId: general.id, incomeClass: 'OFFERING' });
const accountMove = entry('e-acc', { type: 'ACCOUNT_TRANSFER', concept: 'Consignación', amount: 5_000_000n, toAccountId: 'a-nq' });
const buildingOutflow = outflow('o-building', { fundId: building.id, concept: 'Cemento', amount: 2_000_000n });

const entries = [opening, firstTransfer, oldExpense, secondTransfer, reversal, offering, accountMove];
const outflows = [leader, drummer, buildingOutflow];

describe('isSetAside', () => {
  it('is every fund but the General and the retired ones', () => {
    expect([general, titheOfTithes, building, retired, closed].map(isSetAside)).toEqual([false, true, true, false, true]);
  });
});

describe('fundLedger', () => {
  let book: FundLedger;
  beforeEach(() => {
    book = fundLedger(titheOfTithes, entries, outflows, reconciliations);
  });

  it('lists what came in and what went out of the fund, the most recent first, with the running balance', () => {
    expect(book.rows.map(({ id, concept, in: came, out, balance }) => ({ id, concept, in: came, out, balance }))).toEqual([
      { id: 'o-drummer', concept: 'Baterista: Luis Pérez', in: null, out: 8_000_000n, balance: 33_400_000n },
      { id: 'o-leader', concept: 'Líder de alabanza: Ana Gómez', in: null, out: 15_000_000n, balance: 41_400_000n },
      { id: 'e-rev', concept: 'Anulación: Pago al baterista', in: 10_000_000n, out: null, balance: 56_400_000n },
      { id: 'e-t2', concept: 'Diezmo de diezmos · Quincena del 30-nov-2026', in: 12_000_000n, out: null, balance: 46_400_000n },
      { id: 'e-old', concept: 'Pago al baterista', in: null, out: 10_000_000n, balance: 34_400_000n },
      { id: 'e-t1', concept: 'Diezmo de diezmos · Quincena del 15-nov-2026', in: 14_400_000n, out: null, balance: 44_400_000n },
      { id: 'e-opening', concept: 'Saldo inicial', in: 30_000_000n, out: null, balance: 30_000_000n },
    ]);
    expect(book.balance).toBe(33_400_000n);
    expect(book.negative).toBe(false);
  });

  it('gives the same balance as the book, less the outflows', () => {
    const fromBook = fundBalances(entries).get(titheOfTithes.id) ?? 0n;
    expect(book.balance).toBe(fromBook - leader.amount - drummer.amount);
  });

  it('tells the outflows from the entries of the book, and the entries by their state', () => {
    const row = (id: string) => book.rows.find((candidate) => candidate.id === id)!;
    expect(row('o-leader')).toMatchObject({ source: 'OUTFLOW', type: 'OUTFLOW', amount: 15_000_000n, reconciled: false, reversible: false });
    expect(row('e-old')).toMatchObject({ source: 'ENTRY', type: 'EXPENSE', reconciled: true, reversed: true, reversible: false });
    expect(row('e-t2')).toMatchObject({ source: 'ENTRY', type: 'FUND_TRANSFER', reconciled: true, reversed: false, reversible: true });
    expect(row('e-rev')).toMatchObject({ reconciled: false, reversal: { reason: 'Se registró en el fondo equivocado' } });
  });

  it('says the day an entry was reversed, only on the reversed one (issue 400)', () => {
    const row = (id: string) => book.rows.find((candidate) => candidate.id === id)!;
    expect(row('e-old').reversedOn).toBe('2026-12-05');
    expect('reversedOn' in row('e-t2')).toBe(false);
    expect('reversedOn' in row('o-leader')).toBe(false);
  });

  it('keeps the member of an entry that has one, and nothing on the rest (issue 400)', () => {
    const tithe = entry('e-member', { type: 'INCOME', concept: 'Diezmo', amount: 1_000_000n, incomeClass: 'TITHE', memberId: 'p-1' });
    const withMember = fundLedger(titheOfTithes, [tithe, firstTransfer], [leader]);
    const row = (id: string) => withMember.rows.find((candidate) => candidate.id === id)!;
    expect(row('e-member').memberId).toBe('p-1');
    expect('memberId' in row('e-t1')).toBe(false);
    expect('memberId' in row('o-leader')).toBe(false);
  });

  it('leaves out the other funds and what does not move the fund money, like a transfer between accounts', () => {
    expect(book.rows.map((row) => row.id)).not.toContain('e-offering');
    expect(book.rows.map((row) => row.id)).not.toContain('e-acc');
    expect(book.rows.map((row) => row.id)).not.toContain('o-building');
  });

  it('shows a transfer out of the fund as money going out, and a pending transfer without a title', () => {
    const out = entry('e-out', { type: 'FUND_TRANSFER', concept: 'Traslado a protemplo', amount: 3_000_000n, toFundId: building.id });
    const pendingIn = entry('e-in', { type: 'FUND_TRANSFER', concept: 'Traslado', amount: 1_000_000n, fundId: general.id, toFundId: building.id });

    const own = fundLedger(titheOfTithes, [out], []);
    const other = fundLedger(building, [out, pendingIn], []);

    expect(own.rows).toMatchObject([{ id: 'e-out', out: 3_000_000n, in: null, balance: -3_000_000n }]);
    expect(other.rows.map(({ id, concept, in: came }) => ({ id, concept, in: came }))).toEqual([
      { id: 'e-in', concept: 'Traslado', in: 1_000_000n },
      { id: 'e-out', concept: 'Traslado a protemplo', in: 3_000_000n },
    ]);
  });

  it('takes an old income of the fund as money coming in', () => {
    const income = entry('e-inc', { type: 'INCOME', concept: 'Ofrenda para el templo', amount: 4_000_000n, fundId: building.id });
    expect(fundLedger(building, [income], []).rows).toMatchObject([{ id: 'e-inc', in: 4_000_000n, out: null, balance: 4_000_000n }]);
  });

  it('orders the movements of one same day by when they were recorded', () => {
    const first = outflow('o-1', { date: '2026-12-10', amount: 100n });
    const second = entry('e-2', { date: '2026-12-10', type: 'OPENING_BALANCE', amount: 1_000n });
    const third = outflow('o-3', { date: '2026-12-10', amount: 200n });

    expect(fundLedger(titheOfTithes, [second], [third, first]).rows.map((row) => [row.id, row.balance])).toEqual([
      ['o-3', 700n],
      ['e-2', 900n],
      ['o-1', -100n],
    ]);
  });

  it('marks a fund below zero', () => {
    const tooMuch = outflow('o-big', { amount: 100_000_000n });
    expect(fundLedger(titheOfTithes, entries, [tooMuch], reconciliations)).toMatchObject({ balance: -43_600_000n, negative: true });
  });

  it('is empty for a fund without movements', () => {
    expect(fundLedger(closed, entries, outflows)).toEqual({ rows: [], balance: 0n, negative: false });
  });
});

const valid = { date: '2026-12-06', concept: 'Líder de alabanza: Ana Gómez', amount: '150.000' };

describe('planOutflow', () => {
  it('plans an outflow with its date, the concept cleaned up and the exact amount', () => {
    expect(planOutflow(titheOfTithes, { ...valid, concept: '  Líder de  alabanza: Ana Gómez ' })).toEqual({
      ok: true,
      outflow: { fundId: 'f-dd', date: '2026-12-06', concept: 'Líder de alabanza: Ana Gómez', amount: 15_000_000n },
    });
  });

  it('asks for the concept, an amount above zero and a real date, all at once', () => {
    expect(planOutflow(titheOfTithes, { date: '2026-02-30', concept: '  ', amount: '0' })).toEqual({
      ok: false,
      errors: ['La fecha no es válida.', 'Falta el concepto.', 'El monto debe ser mayor que cero.'],
    });
  });

  it('refuses a concept too long and an amount that is not whole pesos', () => {
    expect(planOutflow(titheOfTithes, { ...valid, concept: 'x'.repeat(201), amount: '1,5' })).toEqual({
      ok: false,
      errors: ['El concepto debe tener como máximo 200 caracteres.', 'El monto debe ser en pesos enteros, como 150.000.'],
    });
  });

  it('takes money only out of a set-aside fund that is active', () => {
    expect(planOutflow(general, valid)).toEqual({
      ok: false,
      errors: ['El fondo General no tiene salidas: lo que sale de él es un gasto del libro.'],
    });
    expect(planOutflow(retired, valid)).toEqual({ ok: false, errors: ['El fondo Diezmos no tiene salidas.'] });
    expect(planOutflow(closed, valid)).toEqual({ ok: false, errors: ['El fondo «Fondo viejo» está desactivado: reactívelo para registrar salidas.'] });
    expect(planOutflow(undefined, valid)).toEqual({ ok: false, errors: ['El fondo no existe.'] });
  });
});

describe('planOutflowEdit', () => {
  it('follows the rules of a new one and keeps its fund', () => {
    expect(planOutflowEdit(titheOfTithes, leader, { ...valid, amount: '90.000' })).toEqual({
      ok: true,
      outflow: { fundId: titheOfTithes.id, date: '2026-12-06', concept: 'Líder de alabanza: Ana Gómez', amount: 9_000_000n },
    });
    expect(planOutflowEdit(titheOfTithes, leader, { ...valid, concept: '' })).toEqual({ ok: false, errors: ['Falta el concepto.'] });
  });

  it('corrects nothing of a deactivated fund, which stays with nothing', () => {
    expect(planOutflowEdit(closed, outflow('o-1', { fundId: closed.id }), valid)).toEqual({
      ok: false,
      errors: ['El fondo «Fondo viejo» está desactivado: reactívelo para corregir sus salidas.'],
    });
  });
});

describe('outflowInput and repeatOutflow', () => {
  it('fills the form with what is saved, to correct it', () => {
    expect(outflowInput(leader)).toEqual({ date: '2026-12-05', concept: 'Líder de alabanza: Ana Gómez', amount: '150.000' });
  });

  it('copies an outflow with today as its date, ready to change the amount', () => {
    expect(repeatOutflow(drummer, '2026-12-20')).toEqual({ date: '2026-12-20', concept: 'Baterista: Luis Pérez', amount: '80.000' });
  });
});

describe('outflowWarnings', () => {
  const book = { fund: titheOfTithes, entries, outflows };

  it('warns, without refusing it, when the outflow leaves the fund below zero', () => {
    const planned = { fundId: titheOfTithes.id, date: '2026-12-10', concept: 'Ayuda', amount: 50_000_000n };
    expect(outflowWarnings(book, planned)).toEqual([
      { code: 'FUND_NEGATIVE', message: 'Esta salida deja el fondo «Diezmo de diezmos» en −$166.000.' },
    ]);
  });

  it('says nothing when the fund ends at zero or above', () => {
    const planned = { fundId: titheOfTithes.id, date: '2026-12-10', concept: 'Ayuda', amount: 33_400_000n };
    expect(outflowWarnings(book, planned)).toEqual([]);
  });
});

describe('the opening balance a fund was created with (issue 172)', () => {
  const start = outflow('o-start', { fundId: building.id, date: '2026-12-05', concept: 'Saldo inicial', amount: 20_000_000n });
  const paid = outflow('o-paint', { fundId: building.id, date: '2026-12-12', concept: 'Pintura del salón', amount: 5_000_000n });

  it('is its first entry: money that comes in, which is not an outflow to correct', () => {
    const book = fundLedger(building, [], [paid], [], [start]);

    expect(book.balance).toBe(15_000_000n);
    expect(book.rows.at(-1)).toMatchObject({
      id: 'o-start',
      source: 'OPENING',
      type: 'OPENING_BALANCE',
      concept: 'Saldo inicial',
      in: 20_000_000n,
      out: null,
      balance: 20_000_000n,
      reconciled: false,
      reversible: false,
    });
  });

  it('counts before warning that an outflow leaves the fund below zero', () => {
    const planned = { fundId: building.id, date: '2026-12-13', concept: 'Pago', amount: 20_000_000n };

    expect(outflowWarnings({ fund: building, entries: [], outflows: [], openings: [start] }, planned)).toEqual([]);
  });

  it('is only of its fund', () => {
    expect(fundLedger(titheOfTithes, [], [], [], [start]).rows).toEqual([]);
  });
});

describe('what a card of the screen Fondos says of the last movement (issue 172)', () => {
  const last = (...args: Parameters<typeof fundLedger>) => lastMovementText(fundLedger(...args).rows[0]);

  it('names the reconciliation a transfer came from', () => {
    expect(last(titheOfTithes, [firstTransfer], [], reconciliations)).toBe('Entró $144.000 · Quincena del 15-nov-2026');
  });

  it('says what went out, what for and when', () => {
    const paid = outflow('o-paint', { date: '2026-12-12', concept: 'Pintura del salón', amount: 30_000_000n });

    expect(last(titheOfTithes, [], [paid])).toBe('Salió $300.000 · Pintura del salón · 12-dic-2026');
  });

  it('says the opening balance with its date', () => {
    const start = outflow('o-start', { fundId: building.id, date: '2026-12-22', concept: 'Saldo inicial', amount: 20_000_000n });

    expect(last(building, [], [], [], [start])).toBe('Entró $200.000 · Saldo inicial · 22-dic-2026');
  });

  it('says so when there is none', () => {
    expect(lastMovementText(undefined)).toBe('Sin movimientos todavía');
  });
});

describe('fundsOverview, the screen Fondos (issue 172)', () => {
  const missions = fund('f-ms', 'Misiones');
  const start = outflow('o-start', { fundId: building.id, date: '2026-12-05', concept: 'Saldo inicial', amount: 20_000_000n });
  const view = () =>
    fundsOverview({
      funds: [missions, general, retired, closed, building, titheOfTithes],
      entries: [firstTransfer],
      outflows: [],
      openings: [start],
      reconciliations,
      deactivatedOn: new Map([[closed.id, '2026-11-02']]),
    });

  it('has the active set-aside funds, the Diezmo de diezmos first and the rest by name, each with its balance', () => {
    expect(view().funds).toEqual([
      { id: titheOfTithes.id, name: 'Diezmo de diezmos', kind: 'TITHE_OF_TITHES', balance: 14_400_000n, last: 'Entró $144.000 · Quincena del 15-nov-2026' },
      { id: missions.id, name: 'Misiones', kind: 'REGULAR', balance: 0n, last: 'Sin movimientos todavía' },
      { id: building.id, name: 'Protemplo', kind: 'REGULAR', balance: 20_000_000n, last: 'Entró $200.000 · Saldo inicial · 5-dic-2026' },
    ]);
  });

  it('adds up what is set aside, without the General', () => {
    expect(view().total).toBe(34_400_000n);
  });

  it('keeps the deactivated ones apart, with the day they were, and never the General nor the retired', () => {
    expect(view().inactive).toEqual([{ id: closed.id, name: 'Fondo viejo', balance: 0n, deactivatedOn: '2026-11-02' }]);
  });
});

describe('a deactivated fund keeps its balance (issue 225)', () => {
  const funds = [general, building, closed];
  const catalogs = { funds, accounts: [] };
  const refusal = { ok: false, errors: ['El fondo «Fondo viejo» está desactivado. Reactívelo para cambiar este movimiento.'] };
  const old = entry('e-old', { fundId: closed.id, amount: 4_000_000n, ministryId: 'mi-1' });
  const received = entry('e-received', { type: 'FUND_TRANSFER', fundId: general.id, toFundId: closed.id, amount: 4_000_000n, reconciliationId: 'r-1' });
  const reversalOf = (original: Entry): Entry => {
    const planned = planReversal([original], original, { reason: 'Se anotó de más', date: '2026-12-12' });
    if (!planned.ok) throw new Error(planned.errors.join(' '));
    return { ...planned.entry, id: `r-${original.id}`, recordedAt: at() };
  };

  it('refuses an edit that changes the amount of one of its movements', () => {
    expect(deactivatedRejection(catalogs, { before: old, after: { ...old, amount: 3_000_000n } })).toEqual(refusal);
  });

  it('refuses an edit that moves a movement out of it', () => {
    expect(deactivatedRejection(catalogs, { before: old, after: { ...old, fundId: general.id } })).toEqual(refusal);
  });

  it('refuses the reversal of a movement that came into it or left it', () => {
    expect(deactivatedRejection(catalogs, { after: reversalOf(received) })).toEqual(refusal);
    expect(deactivatedRejection(catalogs, { after: reversalOf({ ...old, reconciliationId: 'r-1' }) })).toEqual(refusal);
  });

  it('refuses deleting a movement that counts in its balance, a pending reversal too', () => {
    expect(deactivatedRejection(catalogs, { before: old })).toEqual(refusal);
    expect(deactivatedRejection(catalogs, { before: reversalOf(received) })).toEqual(refusal);
  });

  it('allows a change that leaves its balance as it was: concept, date or account', () => {
    const after = { ...old, concept: 'Pintura', date: '2026-11-30', accountId: 'a-nt' };
    expect(deactivatedRejection(catalogs, { before: old, after })).toBeNull();
  });

  it('allows the reversal of a transfer between accounts: the fund holds the same', () => {
    const moved = entry('e-moved', { type: 'ACCOUNT_TRANSFER', fundId: closed.id, toAccountId: 'a-nt', amount: 1_000_000n, reconciliationId: 'r-1' });
    expect(deactivatedRejection(catalogs, { after: reversalOf(moved) })).toBeNull();
  });

  it('says nothing of the active funds, so once reactivated everything works as before', () => {
    const reactivated = [general, building, { ...closed, active: true }];
    expect(deactivatedRejection({ funds: reactivated, accounts: [] }, { before: old, after: { ...old, amount: 3_000_000n } })).toBeNull();
    expect(deactivatedRejection({ funds: reactivated, accounts: [] }, { after: reversalOf(received) })).toBeNull();
  });
});

describe('a deactivated account keeps its balance (issue 318)', () => {
  const funds = [general, building];
  const cash = { id: 'a-ef', name: 'Efectivo', kind: 'CASH' as const, active: true };
  const gone = { id: 'a-nq', name: 'Nequi viejo', kind: 'REGULAR' as const, active: false };
  const catalogs = { funds, accounts: [cash, gone] };
  const refusal = { ok: false, errors: ['La cuenta «Nequi viejo» está desactivada. Reactívela para cambiar este movimiento.'] };
  const spent = entry('e-spent', { fundId: general.id, accountId: gone.id, amount: 4_000_000n, ministryId: 'mi-1' });
  const moved = entry('e-moved', { type: 'ACCOUNT_TRANSFER', fundId: general.id, accountId: cash.id, toAccountId: gone.id, amount: 4_000_000n, reconciliationId: 'r-1' });
  const reversalOf = (original: Entry): Entry => {
    const planned = planReversal([original], original, { reason: 'Se anotó de más', date: '2026-12-12' });
    if (!planned.ok) throw new Error(planned.errors.join(' '));
    return { ...planned.entry, id: `r-${original.id}`, recordedAt: at() };
  };

  it('refuses a change of amount, moving the money out of it or into it', () => {
    expect(deactivatedRejection(catalogs, { before: spent, after: { ...spent, amount: 3_000_000n } })).toEqual(refusal);
    expect(deactivatedRejection(catalogs, { before: spent, after: { ...spent, accountId: cash.id } })).toEqual(refusal);
    expect(deactivatedRejection(catalogs, { before: { ...spent, accountId: cash.id }, after: spent })).toEqual(refusal);
  });

  it('refuses deleting, reversing or adding a movement that counts in its balance, either end of a transfer', () => {
    expect(deactivatedRejection(catalogs, { before: spent })).toEqual(refusal);
    expect(deactivatedRejection(catalogs, { before: moved })).toEqual(refusal);
    expect(deactivatedRejection(catalogs, { before: { ...moved, accountId: gone.id, toAccountId: cash.id } })).toEqual(refusal);
    expect(deactivatedRejection(catalogs, { after: reversalOf(moved) })).toEqual(refusal);
    expect(deactivatedRejection(catalogs, { after: spent })).toEqual(refusal);
  });

  it('allows a change that leaves its balance as it was: concept, date, ministry or line item', () => {
    const after = { ...spent, concept: 'Pintura', date: '2026-11-30', ministryId: 'mi-2', lineItemId: 'r-1' };
    expect(deactivatedRejection(catalogs, { before: spent, after })).toBeNull();
  });

  it('counts only the money of the General fund, which is the balance of an account', () => {
    expect(deactivatedRejection(catalogs, { before: { ...spent, fundId: building.id } })).toBeNull();
  });

  it('says nothing of it once reactivated', () => {
    const reactivated = { funds, accounts: [cash, { ...gone, active: true }] };
    expect(deactivatedRejection(reactivated, { before: spent })).toBeNull();
  });
});
