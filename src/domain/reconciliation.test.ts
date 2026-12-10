import { describe, expect, it } from 'vitest';
import type { Fund } from './funds';
import { ledger, planDelete, planEdit, entryInput, type Entry } from './ledger';
import {
  channelDifferences,
  differenceLabel,
  entriesAtClosing,
  fortnightName,
  fortnightOf,
  planClose,
  planOpen,
  planRealMoney,
  proposedIncomeDate,
  skippedFortnights,
  skippedFortnightWarning,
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
  accountId: 'a-ef',
  toAccountId: null,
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
      attendees: [
        { userId: 'u-tes', name: 'Ana Prueba' },
        { userId: 'u-pas', name: 'Pastor Prueba' },
      ],
      fortnight: open.fortnight,
      balancesDate: null,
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

  it('keeps the name each attendee has at the closing, for the minutes (spec #79, story 20)', () => {
    expect(planClose(open, [], people, ['u-pas', 'u-tes', 'u-pas'])).toMatchObject({
      ok: true,
      attendees: [
        { userId: 'u-pas', name: 'Pastor Prueba' },
        { userId: 'u-tes', name: 'Ana Prueba' },
      ],
    });

    const renamed = people.map((person) => (person.userId === 'u-tes' ? { ...person, name: 'Ana María Prueba' } : person));
    expect(planClose(open, [], renamed, ['u-tes'])).toMatchObject({
      ok: true,
      attendees: [{ userId: 'u-tes', name: 'Ana María Prueba' }],
    });
  });

  it('closes a meeting with no pending entries: nothing blocks it', () => {
    expect(planClose(open, [], people, ['u-tes'])).toMatchObject({ ok: true, entryIds: [], attendeeIds: ['u-tes'] });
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
  const catalogs = { funds: [offerings], accounts: [{ id: 'a-ef', name: 'Efectivo', kind: 'CASH' as const, active: true }], members: [], ministries: [], lineItems: [] };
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

const NOTHING_NOTED = { CASH: null, TRANSFER: null };

describe('channelDifferences (stories 47 and 48)', () => {
  const book = [
    entry('2026-12-04', { amount: 50_000_000n }),
    entry('2026-12-05', { type: 'EXPENSE', amount: 8_000_000n }),
    entry('2026-12-05', { amount: 20_000_000n, channel: 'TRANSFER' }),
    entry('2026-12-06', { type: 'CHANNEL_TRANSFER', amount: 10_000_000n, toChannel: 'TRANSFER' }),
    entry('2026-11-20', { amount: 3_000_000n, reconciliationId: 'c-1' }),
  ];

  it('expects in each channel what the whole book says, reconciled and pending', () => {
    expect(channelDifferences(book, NOTHING_NOTED)).toEqual([
      { channel: 'CASH', expected: 35_000_000n, real: null, difference: null, note: null },
      { channel: 'TRANSFER', expected: 30_000_000n, real: null, difference: null, note: null },
    ]);
  });

  it('gives real money minus book for each channel: negative is missing, positive is extra', () => {
    const noted = {
      CASH: { amount: 33_000_000n, note: 'Falta un recibo del aseo' },
      TRANSFER: { amount: 30_500_000n, note: null },
    };

    expect(channelDifferences(book, noted)).toEqual([
      { channel: 'CASH', expected: 35_000_000n, real: 33_000_000n, difference: -2_000_000n, note: 'Falta un recibo del aseo' },
      { channel: 'TRANSFER', expected: 30_000_000n, real: 30_500_000n, difference: 500_000n, note: null },
    ]);
  });

  it('is zero when it squares, also with nothing in a channel and a book in the red', () => {
    const red = [entry('2026-12-05', { type: 'EXPENSE', amount: 1_000_000n })];
    const noted = { CASH: { amount: 0n, note: null }, TRANSFER: { amount: 0n, note: null } };

    expect(channelDifferences(red, noted).map(({ difference }) => difference)).toEqual([1_000_000n, 0n]);
  });
});

describe('entriesAtClosing', () => {
  const closed = [
    { id: 'c-2', closedAt: new Date('2026-12-06T20:00:00Z') },
    { id: 'c-1', closedAt: new Date('2026-11-22T20:00:00Z') },
    { id: 'c-3', closedAt: new Date('2026-12-20T20:00:00Z') },
  ];

  it('is the book as it was when that one closed, whatever was recorded later', () => {
    const entries = [
      entry('2026-11-20', { id: 'first', reconciliationId: 'c-1' }),
      entry('2026-12-04', { id: 'second', reconciliationId: 'c-2' }),
      // Forgotten from November, taken later.
      entry('2026-11-18', { id: 'later', reconciliationId: 'c-3' }),
      entry('2026-12-01', { id: 'pending' }),
    ];

    expect(entriesAtClosing(entries, closed, 'c-2').map(({ id }) => id)).toEqual(['first', 'second']);
  });
});

describe('planRealMoney (stories 47 and 49)', () => {
  const input = { channel: 'CASH', amount: '330.000', note: '  Falta un recibo \n del aseo ' };

  it('takes whole pesos and a note for one channel of the open reconciliation', () => {
    expect(planRealMoney(open, input)).toEqual({
      ok: true,
      channel: 'CASH',
      realMoney: { amount: 33_000_000n, note: 'Falta un recibo del aseo' },
    });
  });

  it('takes zero, since a channel can be empty, and an empty note', () => {
    expect(planRealMoney(open, { channel: 'TRANSFER', amount: '0', note: '   ' })).toEqual({
      ok: true,
      channel: 'TRANSFER',
      realMoney: { amount: 0n, note: null },
    });
  });

  it.each([
    [{ amount: '' }, 'Falta el monto.'],
    [{ amount: '-5' }, 'El monto debe ser en pesos enteros, como 150.000.'],
    [{ channel: 'CHEQUE' }, 'Elija el medio: efectivo o transferencia.'],
    [{ note: 'a'.repeat(501) }, 'La nota debe tener como máximo 500 caracteres.'],
  ])('rejects %o', (change, error) => {
    expect(planRealMoney(open, { ...input, ...change })).toEqual({ ok: false, errors: [error] });
  });

  it('rejects a closed reconciliation and none at all', () => {
    expect(planRealMoney({ status: 'CLOSED' }, input)).toEqual({ ok: false, errors: ['La conciliación ya está cerrada: no se reabre.'] });
    expect(planRealMoney(null, input)).toEqual({ ok: false, errors: ['No hay una conciliación abierta.'] });
  });
});

describe('differenceLabel', () => {
  it('says in words whether money is missing, is extra or squares', () => {
    expect(differenceLabel(null)).toBe('Sin anotar');
    expect(differenceLabel(0n)).toBe('Cuadra');
    expect(differenceLabel(-2_000_000n)).toBe('Falta $20.000');
    expect(differenceLabel(500_000n)).toBe('Sobra $5.000');
  });
});

describe('skippedFortnights: a whole fortnight left without a reconciliation (story 43)', () => {
  const closedOn = (...fortnights: string[]) => fortnights.map((fortnight) => ({ status: 'CLOSED' as const, fortnight }));

  it('is the fortnights between the last one reconciled and the one a meeting held today would close', () => {
    // Last closed: 31-oct. A meeting on 6-dic closes 30-nov: 15-nov was left out.
    expect(skippedFortnights(closedOn('2026-10-31'), '2026-12-06')).toEqual(['2026-11-15']);
    expect(skippedFortnights(closedOn('2026-10-15'), '2026-12-06')).toEqual(['2026-10-31', '2026-11-15']);
  });

  it('is none when the meeting comes in time, or twice in the same fortnight', () => {
    expect(skippedFortnights(closedOn('2026-11-15'), '2026-12-06')).toEqual([]);
    expect(skippedFortnights(closedOn('2026-11-30'), '2026-12-15')).toEqual([]);
    // On the 15th the fortnight before is still the one being closed.
    expect(skippedFortnights(closedOn('2026-11-15'), '2026-12-15')).toEqual([]);
    expect(skippedFortnights(closedOn('2026-11-15'), '2026-12-16')).toEqual(['2026-11-30']);
  });

  it('walks ends of month of every length and the change of year', () => {
    expect(skippedFortnights(closedOn('2027-02-15'), '2027-04-01')).toEqual(['2027-02-28', '2027-03-15']);
    expect(skippedFortnights(closedOn('2026-12-15'), '2027-01-20')).toEqual(['2026-12-31']);
  });

  it('counts from the latest closed one, whatever the order, and ignores the open one', () => {
    const reconciliations = [
      ...closedOn('2026-10-31', '2026-09-15'),
      { status: 'OPEN' as const, fortnight: '2026-11-30' },
    ];

    expect(skippedFortnights(reconciliations, '2026-12-06')).toEqual(['2026-11-15']);
  });

  it('is none before the first reconciliation', () => {
    expect(skippedFortnights([], '2026-12-06')).toEqual([]);
  });

  it('says which ones in words, and nothing when none was skipped', () => {
    expect(skippedFortnightWarning([])).toBeNull();
    expect(skippedFortnightWarning(['2026-11-15'])).toBe('Quedó sin conciliación la quincena del 15 de noviembre.');
    expect(skippedFortnightWarning(['2026-10-31', '2026-11-15'])).toBe(
      'Quedaron sin conciliación 2 quincenas: la del 31 de octubre y la del 15 de noviembre.',
    );
    // A long gap names only its ends.
    expect(skippedFortnightWarning(['2026-09-30', '2026-10-15', '2026-10-31'])).toBe(
      'Quedaron sin conciliación 3 quincenas, desde la del 30 de septiembre hasta la del 31 de octubre.',
    );
  });
});

describe('proposedIncomeDate (spec 113, stories 21 to 23)', () => {
  it('is the fortnight of the open reconciliation, whatever the day', () => {
    expect(proposedIncomeDate('2026-12-18', '2026-12-15', '2026-11-30')).toBe('2026-12-15');
    expect(proposedIncomeDate('2027-01-20', '2026-12-15', '2026-11-30')).toBe('2026-12-15');
  });

  it('is the last 15th or end of month passed, while no reconciliation has closed it', () => {
    expect(proposedIncomeDate('2026-12-16', null, '2026-11-30')).toBe('2026-12-15');
    // A church that has held none yet.
    expect(proposedIncomeDate('2026-12-08', null, null)).toBe('2026-11-30');
  });

  it('is the next 15th or end of month once that one is closed', () => {
    expect(proposedIncomeDate('2026-12-07', null, '2026-11-30')).toBe('2026-12-15');
    expect(proposedIncomeDate('2026-12-20', null, '2026-12-15')).toBe('2026-12-31');
    expect(proposedIncomeDate('2027-01-02', null, '2026-12-31')).toBe('2027-01-15');
  });

  it('counts the 15th and the end of month as not passed on the day of a meeting held then', () => {
    // The meeting of 15-dic closes the quincena del 30-nov: what comes in afterwards is of the 15th.
    expect(proposedIncomeDate('2026-12-15', null, fortnightOf('2026-12-15'))).toBe('2026-12-15');
    expect(proposedIncomeDate('2026-12-31', null, fortnightOf('2026-12-31'))).toBe('2026-12-31');
  });

  it('knows the end of February', () => {
    expect(proposedIncomeDate('2027-02-20', null, '2027-02-15')).toBe('2027-02-28');
    expect(proposedIncomeDate('2027-03-01', null, '2027-02-15')).toBe('2027-02-28');
    expect(proposedIncomeDate('2028-02-29', null, '2028-02-15')).toBe('2028-02-29');
  });

  it('starts from the first reconciliation, of the opening balances', () => {
    // While it is open it is the open one; closed, it is named after the date of the balances.
    expect(proposedIncomeDate('2026-12-08', '2026-11-30', null)).toBe('2026-11-30');
    expect(proposedIncomeDate('2026-12-08', null, '2026-11-30')).toBe('2026-12-15');
    expect(proposedIncomeDate('2026-12-08', null, '2026-11-15')).toBe('2026-11-30');
  });
});
