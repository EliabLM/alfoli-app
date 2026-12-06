import { describe, expect, it } from 'vitest';
import type { Fund } from './funds';
import { ledger, planDelete, planEdit, entryInput, type Entry } from './ledger';
import {
  fortnightName,
  fortnightOf,
  planClose,
  planOpen,
  type ChurchPerson,
  type Reconciliation,
} from './reconciliation';

const offerings: Fund = { id: 'f-of', name: 'Ofrendas', kind: 'OFFERINGS', active: true, restricted: false };

let sequence = 0;
const entry = (date: string, extra: Partial<Entry> = {}): Entry => ({
  id: `e-${++sequence}`,
  type: 'INCOME',
  date,
  concept: `Ofrenda del ${date}`,
  amount: 10_000_000n,
  fundId: offerings.id,
  channel: 'CASH',
  toFundId: null,
  toChannel: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date(`${date}T15:00:00Z`),
  reconciliationId: null,
  ...extra,
});

const open: Reconciliation = {
  id: 'c-2',
  status: 'OPEN',
  fortnight: '2026-11-30',
  meetingDate: '2026-12-06',
  openedAt: new Date('2026-12-06T20:00:00Z'),
  closedAt: null,
};
const closed: Reconciliation = {
  ...open,
  id: 'c-1',
  status: 'CLOSED',
  fortnight: '2026-11-15',
  meetingDate: '2026-11-22',
  openedAt: new Date('2026-11-22T20:00:00Z'),
  closedAt: new Date('2026-11-22T22:00:00Z'),
};

const people: ChurchPerson[] = [
  { userId: 'u-tes', name: 'Ana Prueba', role: 'TREASURER' },
  { userId: 'u-pas', name: 'Pastor Prueba', role: 'PASTOR' },
];

describe('the fortnight of a meeting (story 42, ADR 0002)', () => {
  it('names the meeting of 6-dic the quincena del 30-nov', () => {
    expect(fortnightOf('2026-12-06')).toBe('2026-11-30');
    expect(fortnightName('2026-11-30')).toBe('quincena del 30 de noviembre');
  });

  it('is the last 15th or end of month already passed on the day of the meeting', () => {
    expect(fortnightOf('2026-12-16')).toBe('2026-12-15');
    expect(fortnightOf('2026-12-31')).toBe('2026-12-15');
    // The 15th has not passed yet on the 15th: the meeting closes the fortnight before.
    expect(fortnightOf('2026-12-15')).toBe('2026-11-30');
    expect(fortnightOf('2027-01-01')).toBe('2026-12-31');
    expect(fortnightOf('2027-03-02')).toBe('2027-02-28');
    expect(fortnightOf('2028-03-02')).toBe('2028-02-29');
    expect(fortnightName('2026-12-15')).toBe('quincena del 15 de diciembre');
    expect(fortnightName('2027-02-28')).toBe('quincena del 28 de febrero');
  });
});

describe('opening a reconciliation (story 41)', () => {
  it('opens on the day of the meeting, in the church time zone, with the name of its fortnight', () => {
    // 6-dic 9 p. m. in Bogotá is already 7-dic in UTC.
    expect(planOpen([closed], new Date('2026-12-07T02:00:00Z'))).toEqual({
      ok: true,
      reconciliation: { meetingDate: '2026-12-06', fortnight: '2026-11-30' },
    });
  });

  it('refuses a second one while another is open: one open per church', () => {
    expect(planOpen([closed, open], new Date('2026-12-06T21:00:00Z'))).toEqual({
      ok: false,
      errors: ['Ya hay una conciliación abierta: hay que cerrarla antes de abrir otra.'],
    });
  });
});

describe('closing a reconciliation (stories 41, 53 and 54)', () => {
  it('takes every pending entry whatever its date, and leaves the reconciled ones alone', () => {
    const late = entry('2026-12-04');
    const forgotten = entry('2026-10-02');
    const before = entry('2026-11-20', { reconciliationId: closed.id });

    expect(planClose(open, [late, forgotten, before], people, ['u-tes', 'u-pas'])).toEqual({
      ok: true,
      entryIds: [forgotten.id, late.id],
      attendeeIds: ['u-tes', 'u-pas'],
    });
  });

  it('asks who was present: at least one, from the people of the church, each once', () => {
    expect(planClose(open, [], people, [])).toEqual({
      ok: false,
      errors: ['Falta marcar quiénes estuvieron presentes en la reunión.'],
    });
    expect(planClose(open, [], people, ['u-otra-iglesia'])).toEqual({
      ok: false,
      errors: ['Uno de los presentes no es de la iglesia.'],
    });
    expect(planClose(open, [], people, ['u-pas', 'u-pas'])).toMatchObject({ ok: true, attendeeIds: ['u-pas'] });
  });

  it('closes a meeting with no pending entries: nothing blocks it', () => {
    expect(planClose(open, [], people, ['u-tes'])).toEqual({ ok: true, entryIds: [], attendeeIds: ['u-tes'] });
  });

  it('does not close one that is not open, and a closed one is never reopened', () => {
    expect(planClose(null, [], people, ['u-tes'])).toEqual({ ok: false, errors: ['No hay una conciliación abierta.'] });
    expect(planClose(closed, [], people, ['u-tes'])).toEqual({
      ok: false,
      errors: ['La conciliación ya está cerrada: no se reabre.'],
    });
  });
});

describe('a reconciled entry (story 36)', () => {
  const catalogs = { funds: [offerings], members: [], ministries: [], lineItems: [] };
  const reconciled = entry('2026-12-04', { reconciliationId: closed.id });
  const pending = entry('2026-12-04');
  const refusal = { ok: false, errors: ['El movimiento ya está conciliado: no se edita ni se borra, solo se anula.'] };

  it('is not edited', () => {
    expect(planEdit(catalogs, reconciled, { ...entryInput(reconciled), concept: 'Otro' })).toEqual(refusal);
    expect(planEdit(catalogs, pending, { ...entryInput(pending), concept: 'Otro' })).toMatchObject({ ok: true });
  });

  it('is not deleted', () => {
    expect(planDelete(reconciled)).toEqual(refusal);
    expect(planDelete(pending)).toEqual({ ok: true });
  });

  it('shows as reconciled in the ledger, and a pending one as pending', () => {
    const book = ledger([offerings], [reconciled, pending]);
    expect(book.rows.map((row) => [row.id, row.reconciled])).toEqual([
      [reconciled.id, true],
      [pending.id, false],
    ]);
  });
});
