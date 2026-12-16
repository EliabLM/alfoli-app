import { describe, expect, it } from 'vitest';
import type { Fund } from './funds';
import { ledger, planDelete, planEdit, entryInput, type Entry } from './ledger';
import {
  closingSummary,
  accountDifferences,
  closingDifferences,
  differenceLabel,
  entriesAtClosing,
  fortnightName,
  fortnightOf,
  neighbourReconciliations,
  planClose,
  planOpen,
  planRealMoney,
  planTitleChange,
  proposedIncomeDate,
  proposedTitle,
  realMoneySummary,
  skippedFortnights,
  skippedFortnightWarning,
  type ChurchPerson,
  type Reconciliation,
  planDeletion,
} from './reconciliation';

const offerings: Fund = { id: 'f-of', name: 'General', kind: 'GENERAL', active: true, restricted: false };

let sequence = 0;
const entry = (date: string, extra: Partial<Entry> = {}): Entry => ({
  id: `e-${++sequence}`,
  type: 'INCOME',
  date,
  concept: `Ofrenda del ${date}`,
  amount: 10_000_000n,
  fundId: offerings.id,
  incomeClass: 'OFFERING',
  accountId: 'a-ef',
  toAccountId: null,
  toFundId: null,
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
  title: 'Quincena del 30-nov-2026',
  fortnight: '2026-11-30',
  meetingDate: '2026-12-06',
  openedAt: new Date('2026-12-06T20:00:00Z'),
  closedAt: null,
};
const closed: Reconciliation = {
  ...open,
  id: 'c-1',
  status: 'CLOSED',
  title: 'Quincena del 15-nov-2026',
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
    expect(fortnightOf('2026-12-15')).toBe('2026-11-30');
    expect(fortnightOf('2027-01-01')).toBe('2026-12-31');
    expect(fortnightOf('2027-03-02')).toBe('2027-02-28');
    expect(fortnightOf('2028-03-02')).toBe('2028-02-29');
    expect(fortnightName('2026-12-15')).toBe('quincena del 15 de diciembre');
    expect(fortnightName('2027-02-28')).toBe('quincena del 28 de febrero');
  });
});

describe('the proposed title (issue 331)', () => {
  const titleOn = (meetingDate: string) => proposedTitle(fortnightOf(meetingDate));

  it('is the last 15th or end of month passed on the day of the meeting, with its year', () => {
    expect(titleOn('2026-12-16')).toBe('Quincena del 15-dic-2026');
    expect(titleOn('2026-12-28')).toBe('Quincena del 15-dic-2026');
    expect(titleOn('2026-12-15')).toBe('Quincena del 30-nov-2026');
  });

  it('carries the year of the fortnight, not that of the meeting', () => {
    expect(titleOn('2026-12-31')).toBe('Quincena del 15-dic-2026');
    expect(titleOn('2027-01-01')).toBe('Quincena del 31-dic-2026');
    expect(titleOn('2027-01-15')).toBe('Quincena del 31-dic-2026');
    expect(titleOn('2027-01-16')).toBe('Quincena del 15-ene-2027');
  });

  it('knows the end of February', () => {
    expect(titleOn('2027-03-02')).toBe('Quincena del 28-feb-2027');
    expect(titleOn('2028-03-02')).toBe('Quincena del 29-feb-2028');
  });
});

describe('opening a reconciliation (story 41)', () => {
  it('opens on the day of the meeting, in the church time zone, with the proposed title', () => {
    expect(planOpen([closed], new Date('2026-12-07T02:00:00Z'))).toEqual({
      ok: true,
      reconciliation: { meetingDate: '2026-12-06', fortnight: '2026-11-30', title: 'Quincena del 30-nov-2026' },
    });
  });

  it('refuses a second one while another is open: one open per church', () => {
    expect(planOpen([closed, open], new Date('2026-12-06T21:00:00Z'))).toEqual({
      ok: false,
      errors: ['Ya hay una conciliación abierta: hay que cerrarla antes de abrir otra.'],
    });
  });
});

describe('the title written by the treasurer (issue 332)', () => {
  const now = new Date('2026-12-16T20:00:00Z');
  const openedWith = (title: string) => planOpen([closed], now, title);
  const meeting = { status: 'OPEN', opening: false, fortnight: '2026-12-15' } as const;
  const tooLong = { ok: false, errors: ['El título debe tener como máximo 80 caracteres.'] };

  it.each(['Reunión de diciembre', 'vigilia  de  fin de año', 'Junta #3 · ñ'])('keeps «%s» as written', (title) => {
    expect(openedWith(title)).toMatchObject({ ok: true, reconciliation: { title, fortnight: '2026-12-15' } });
    expect(planTitleChange(meeting, title)).toEqual({ ok: true, title });
  });

  it('drops the spaces around it', () => {
    expect(openedWith('  Reunión de diciembre ')).toMatchObject({ reconciliation: { title: 'Reunión de diciembre' } });
    expect(planTitleChange(meeting, '  Reunión de diciembre ')).toEqual({ ok: true, title: 'Reunión de diciembre' });
  });

  it.each(['', '   ', '\t\n'])('takes the proposal for %j', (title) => {
    expect(openedWith(title)).toMatchObject({ reconciliation: { title: 'Quincena del 15-dic-2026' } });
    expect(planTitleChange({ ...meeting, fortnight: '2026-11-30' }, title)).toEqual({ ok: true, title: 'Quincena del 30-nov-2026' });
  });

  it('takes 80 characters and refuses 81 whole, without cutting', () => {
    expect(openedWith('x'.repeat(80))).toMatchObject({ reconciliation: { title: 'x'.repeat(80) } });
    expect(openedWith('x'.repeat(81))).toEqual(tooLong);
    expect(planTitleChange(meeting, 'x'.repeat(80))).toEqual({ ok: true, title: 'x'.repeat(80) });
    expect(planTitleChange(meeting, 'x'.repeat(81))).toEqual(tooLong);
  });

  it('does not count the spaces around it', () => {
    expect(planTitleChange(meeting, `  ${'x'.repeat(80)}  `)).toEqual({ ok: true, title: 'x'.repeat(80) });
  });

  it('does not change once closed', () => {
    expect(planTitleChange({ ...meeting, status: 'CLOSED' }, 'Otro')).toEqual({
      ok: false,
      errors: ['La conciliación ya está cerrada: no se reabre.'],
    });
  });

  it('does not change without a reconciliation', () => {
    expect(planTitleChange(null, 'Otro')).toEqual({ ok: false, errors: ['No hay una conciliación abierta.'] });
  });

  it('does not change in the opening balances', () => {
    expect(planTitleChange({ ...meeting, opening: true }, 'Otro')).toEqual({
      ok: false,
      errors: ['La conciliación de saldos iniciales no cambia de nombre.'],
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

const cash = { id: 'a-ef', name: 'Efectivo', kind: 'CASH' as const, active: true };
const nequi = { id: 'a-nt', name: 'Nequi del tesorero', kind: 'REGULAR' as const, active: true };
const pastorNequi = { id: 'a-np', name: 'Nequi del pastor', kind: 'REGULAR' as const, active: true };
const old = { id: 'a-old', name: 'Cuenta vieja', kind: 'REGULAR' as const, active: false };
const accounts = [cash, nequi, pastorNequi, old];

const inNequi = { accountId: nequi.id };
const book = [
  entry('2026-12-04', { amount: 50_000_000n }),
  entry('2026-12-05', { type: 'EXPENSE', amount: 8_000_000n }),
  entry('2026-12-05', { amount: 20_000_000n, ...inNequi }),
  entry('2026-12-05', { amount: 7_000_000n, accountId: pastorNequi.id }),
  entry('2026-12-06', { type: 'ACCOUNT_TRANSFER', amount: 10_000_000n, toAccountId: nequi.id }),
  entry('2026-11-20', { amount: 3_000_000n, reconciliationId: 'c-1' }),
];
const line = (account: { id: string; name: string; kind: 'CASH' | 'REGULAR'; active: boolean }, expected: bigint) => ({
  accountId: account.id,
  name: account.name,
  kind: account.kind,
  active: account.active,
  expected,
  real: null,
  difference: null,
  note: null,
});

describe('accountDifferences: the real money against the book, account by account (spec 155)', () => {
  it('expects in each account what the whole book says, reconciled and pending', () => {
    expect(accountDifferences(book, accounts, {})).toEqual([
      line(cash, 35_000_000n),
      line(nequi, 30_000_000n),
      line(pastorNequi, 7_000_000n),
    ]);
  });

  it('gives real money minus book for each account: negative is missing, positive is extra', () => {
    const noted = {
      [cash.id]: { amount: 33_000_000n, note: 'Falta un recibo del aseo' },
      [nequi.id]: { amount: 30_500_000n, note: null },
    };

    expect(accountDifferences(book, accounts, noted)).toEqual([
      { ...line(cash, 35_000_000n), real: 33_000_000n, difference: -2_000_000n, note: 'Falta un recibo del aseo' },
      { ...line(nequi, 30_000_000n), real: 30_500_000n, difference: 500_000n },
      line(pastorNequi, 7_000_000n),
    ]);
  });

  it('shows a deactivated account only while it has a balance', () => {
    const left = [...book, entry('2026-12-05', { amount: 100n, accountId: old.id })];

    expect(accountDifferences(left, accounts, {}).at(-1)).toEqual(line(old, 100n));
    expect(accountDifferences(book, accounts, {}).map(({ accountId }) => accountId)).not.toContain(old.id);
  });

  it('is zero when it squares, also with an empty account and a book in the red', () => {
    const red = [entry('2026-12-05', { type: 'EXPENSE', amount: 1_000_000n })];
    const noted = { [cash.id]: { amount: 0n, note: null }, [nequi.id]: { amount: 0n, note: null } };

    expect(accountDifferences(red, [cash, nequi], noted).map(({ difference }) => difference)).toEqual([1_000_000n, 0n]);
  });
});

describe('closingDifferences: what a closed reconciliation shows', () => {
  const noted = { [pastorNequi.id]: { amount: 0n, note: 'Se pasó todo al tesorero' } };
  const cashOnly = [entry('2026-12-04', { amount: 100n })];

  it('keeps Efectivo and the first digital account, as the minutes had them, also if empty or deactivated since', () => {
    const closedNequi = { ...nequi, active: false };

    expect(closingDifferences(cashOnly, [cash, closedNequi, pastorNequi], {})).toEqual([line(cash, 100n), line(closedNequi, 0n)]);
  });

  it('adds any other with money noted or with a balance at the closing, and not one created later', () => {
    const left = [...cashOnly, entry('2026-12-04', { amount: 5n, accountId: old.id })];

    expect(closingDifferences(left, accounts, noted).map(({ accountId }) => accountId)).toEqual([cash.id, nequi.id, pastorNequi.id, old.id]);
    expect(closingDifferences(cashOnly, accounts, {}).map(({ accountId }) => accountId)).toEqual([cash.id, nequi.id]);
  });
});

describe('the real money against the fund General only (issue 173)', () => {
  const general = offerings.id;
  const offering = entry('2026-12-04', { amount: 100_000_000n, reconciliationId: 'c-1' });
  const toTithes = entry('2026-12-06', { type: 'FUND_TRANSFER', incomeClass: null, amount: 10_000_000n, toFundId: 'f-dd', reconciliationId: 'c-1' });
  const oldBuilding = entry('2026-11-20', { incomeClass: null, amount: 7_000_000n, fundId: 'f-pt', accountId: nequi.id, reconciliationId: 'c-1' });
  const entries = [offering, toTithes, oldBuilding];

  it('expects in each account only what the book says of the fund General', () => {
    expect(accountDifferences(entries, accounts, {}, general)).toEqual([line(cash, 90_000_000n), line(nequi, 0n), line(pastorNequi, 0n)]);
  });

  it('squares when the money of the funds is not counted: their outflows make no difference', () => {
    const noted = { [cash.id]: { amount: 90_000_000n, note: null }, [nequi.id]: { amount: 0n, note: null } };

    expect(accountDifferences(entries, accounts, noted, general).map(({ difference }) => difference)).toEqual([0n, 0n, null]);
  });

  it('keeps every fund in a reconciliation that counted them all, closed before', () => {
    expect(closingDifferences(entries, accounts, {})).toEqual([line(cash, 100_000_000n), line(nequi, 7_000_000n)]);
    expect(closingDifferences(entries, accounts, {}, { fundId: general, reconciliationId: 'c-2' })).toEqual([line(cash, 90_000_000n), line(nequi, 0n)]);
  });

  it('compares a meeting before its own distribution: the pastors count the money before setting it apart', () => {
    const pending = [{ ...offering, reconciliationId: null }, { ...toTithes, reconciliationId: null }];

    expect(accountDifferences(pending, accounts, {}, general)).toEqual([line(cash, 100_000_000n), line(nequi, 0n), line(pastorNequi, 0n)]);
    expect(closingDifferences(entries, accounts, {}, { fundId: general, reconciliationId: 'c-1' })).toEqual([line(cash, 100_000_000n), line(nequi, 0n)]);
  });

  it('leaves out of the comparison everything the closing of the meeting created from its distribution (issue 165)', () => {
    const payment = entry('2026-12-06', { type: 'EXPENSE', incomeClass: null, amount: 30_000_000n, distributionLineId: 'l-1', reconciliationId: 'c-1' });
    const book = [...entries, payment];

    expect(closingDifferences(book, accounts, {}, { fundId: general, reconciliationId: 'c-1' })).toEqual([line(cash, 100_000_000n), line(nequi, 0n)]);
    expect(accountDifferences(book, accounts, {}, general)).toEqual([line(cash, 60_000_000n), line(nequi, 0n), line(pastorNequi, 0n)]);
  });

  it('asks for no real money in a deactivated account that only holds money of a set-aside fund', () => {
    const left = [entry('2026-12-05', { incomeClass: null, fundId: 'f-pt', accountId: old.id })];

    expect(accountDifferences(left, accounts, {}, general).map(({ accountId }) => accountId)).not.toContain(old.id);
    expect(planRealMoney(open, { accountId: old.id, amount: '0', note: '' }, accounts, left, general)).toEqual({
      ok: false,
      errors: ['La cuenta «Cuenta vieja» está desactivada y sin saldo: no hay plata real que anotar.'],
    });
  });
});

describe('realMoneySummary', () => {
  const of = (...differences: (bigint | null)[]) => differences.map((difference) => ({ difference }));

  it.each([
    [of(0n, -1n, null), '3 cuentas · 1 cuadra · 1 con diferencia · 1 sin anotar'],
    [of(0n, 0n), '2 cuentas · 2 cuadran'],
    [of(null), '1 cuenta · 0 cuadran · 1 sin anotar'],
    [of(5n, -5n), '2 cuentas · 0 cuadran · 2 con diferencia'],
  ])('counts how many square, differ and are missing', (differences, summary) => {
    expect(realMoneySummary(differences)).toBe(summary);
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
      entry('2026-11-18', { id: 'later', reconciliationId: 'c-3' }),
      entry('2026-12-01', { id: 'pending' }),
    ];

    expect(entriesAtClosing(entries, closed, 'c-2').map(({ id }) => id)).toEqual(['first', 'second']);
  });
});

describe('planRealMoney (stories 47 and 49)', () => {
  const input = { accountId: cash.id, amount: '330.000', note: '  Falta un recibo \n del aseo ' };
  const plan = (change: Partial<typeof input> = {}, entries: Entry[] = []) =>
    planRealMoney(open, { ...input, ...change }, accounts, entries);

  it('takes whole pesos and a note for one account in the open reconciliation', () => {
    expect(plan()).toEqual({ ok: true, accountId: cash.id, realMoney: { amount: 33_000_000n, note: 'Falta un recibo del aseo' } });
  });

  it('takes zero, since an account can be empty, and an empty note', () => {
    expect(plan({ accountId: pastorNequi.id, amount: '0', note: '   ' })).toEqual({
      ok: true,
      accountId: pastorNequi.id,
      realMoney: { amount: 0n, note: null },
    });
  });

  it.each([
    [{ amount: '' }, 'Falta el monto.'],
    [{ amount: '-5' }, 'El monto debe ser en pesos enteros, como 150.000.'],
    [{ accountId: 'a-of-another-church' }, 'La cuenta no existe.'],
    [{ accountId: old.id }, 'La cuenta «Cuenta vieja» está desactivada y sin saldo: no hay plata real que anotar.'],
    [{ note: 'a'.repeat(501) }, 'La nota debe tener como máximo 500 caracteres.'],
  ])('rejects %o', (change, error) => {
    expect(plan(change)).toEqual({ ok: false, errors: [error] });
  });

  it('takes a deactivated account that still has a balance', () => {
    expect(plan({ accountId: old.id }, [entry('2026-12-05', { accountId: old.id })])).toMatchObject({ ok: true });
  });

  it('rejects a closed reconciliation and none at all', () => {
    expect(planRealMoney({ status: 'CLOSED' }, input, accounts, [])).toEqual({
      ok: false,
      errors: ['La conciliación ya está cerrada: no se reabre.'],
    });
    expect(planRealMoney(null, input, accounts, [])).toEqual({ ok: false, errors: ['No hay una conciliación abierta.'] });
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
    expect(skippedFortnights(closedOn('2026-10-31'), '2026-12-06')).toEqual(['2026-11-15']);
    expect(skippedFortnights(closedOn('2026-10-15'), '2026-12-06')).toEqual(['2026-10-31', '2026-11-15']);
  });

  it('is none when the meeting comes in time, or twice in the same fortnight', () => {
    expect(skippedFortnights(closedOn('2026-11-15'), '2026-12-06')).toEqual([]);
    expect(skippedFortnights(closedOn('2026-11-30'), '2026-12-15')).toEqual([]);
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
    expect(proposedIncomeDate('2026-12-08', null, null)).toBe('2026-11-30');
  });

  it('is the next 15th or end of month once that one is closed', () => {
    expect(proposedIncomeDate('2026-12-07', null, '2026-11-30')).toBe('2026-12-15');
    expect(proposedIncomeDate('2026-12-20', null, '2026-12-15')).toBe('2026-12-31');
    expect(proposedIncomeDate('2027-01-02', null, '2026-12-31')).toBe('2027-01-15');
  });

  it('counts the 15th and the end of month as not passed on the day of a meeting held then', () => {
    expect(proposedIncomeDate('2026-12-15', null, fortnightOf('2026-12-15'))).toBe('2026-12-15');
    expect(proposedIncomeDate('2026-12-31', null, fortnightOf('2026-12-31'))).toBe('2026-12-31');
  });

  it('knows the end of February', () => {
    expect(proposedIncomeDate('2027-02-20', null, '2027-02-15')).toBe('2027-02-28');
    expect(proposedIncomeDate('2027-03-01', null, '2027-02-15')).toBe('2027-02-28');
    expect(proposedIncomeDate('2028-02-29', null, '2028-02-15')).toBe('2028-02-29');
  });

  it('starts from the first reconciliation, of the opening balances', () => {
    expect(proposedIncomeDate('2026-12-08', '2026-11-30', null)).toBe('2026-11-30');
    expect(proposedIncomeDate('2026-12-08', null, '2026-11-30')).toBe('2026-12-15');
    expect(proposedIncomeDate('2026-12-08', null, '2026-11-15')).toBe('2026-11-30');
  });
});

describe('the minutes before and after one (spec 175, ticket #179)', () => {
  const held = (id: string, meetingDate: string, extra: Partial<Reconciliation> = {}): Reconciliation => ({
    id,
    status: 'CLOSED',
    title: proposedTitle(fortnightOf(meetingDate)),
    fortnight: fortnightOf(meetingDate),
    meetingDate,
    openedAt: new Date(`${meetingDate}T20:00:00Z`),
    closedAt: new Date(`${meetingDate}T22:00:00Z`),
    ...extra,
  });
  const november = held('nov', '2026-11-22');
  const early = held('dec-early', '2026-12-06');
  const late = held('dec-late', '2026-12-20');
  const ids = (reconciliations: Reconciliation[], id: string) => {
    const { previous, next } = neighbourReconciliations(reconciliations, id);
    return [previous?.id ?? null, next?.id ?? null];
  };

  it('are the ones of the meetings right before and right after, in whatever order they come', () => {
    expect(ids([late, november, early], 'dec-early')).toEqual(['nov', 'dec-late']);
  });

  it('there is none before the first one, nor after the last one', () => {
    expect(ids([late, november, early], 'nov')).toEqual([null, 'dec-early']);
    expect(ids([late, november, early], 'dec-late')).toEqual(['dec-early', null]);
    expect(ids([november], 'nov')).toEqual([null, null]);
  });

  it('go by the day of the meeting, not by when each one was closed', () => {
    const closedWeeksLater = held('nov', '2026-11-22', { closedAt: new Date('2027-01-10T22:00:00Z') });

    expect(ids([closedWeeksLater, early, late], 'dec-early')).toEqual(['nov', 'dec-late']);
  });

  it('two meetings of the same day go in the order they were closed', () => {
    const morning = held('morning', '2026-12-06', { closedAt: new Date('2026-12-06T15:00:00Z') });
    const night = held('night', '2026-12-06', { closedAt: new Date('2026-12-07T01:00:00Z') });

    expect(ids([night, late, morning, november], 'morning')).toEqual(['nov', 'night']);
    expect(ids([night, late, morning, november], 'night')).toEqual(['morning', 'dec-late']);
  });

  it('the open one is never one of them', () => {
    const open = held('open', '2027-01-03', { status: 'OPEN', closedAt: null });

    expect(ids([november, late, open], 'dec-late')).toEqual(['nov', null]);
    expect(ids([november, late, open], 'open')).toEqual([null, null]);
  });
});

describe('closingSummary: how a closed reconciliation squared, in one line (#260)', () => {
  const line = (name: string, difference: bigint | null) => ({ name, difference });

  it.each([
    [1, 'Cuadró en la cuenta'],
    [2, 'Cuadró en las dos cuentas'],
    [3, 'Cuadró en las tres cuentas'],
    [11, 'Cuadró en las 11 cuentas'],
  ])('when every one of %i squares', (count, text) => {
    const square = Array.from({ length: count }, (_, index) => line(`Cuenta ${index}`, 0n));

    expect(closingSummary(square)).toEqual({ text, warns: false });
  });

  it('names what does not square and warns', () => {
    const differences = [line('Efectivo', -2_000_000n), line('Nequi', 0n), line('Banco', 500_000n)];

    expect(closingSummary(differences)).toEqual({ text: 'Efectivo: Falta $20.000 · Banco: Sobra $5.000', warns: true });
  });

  it('says which account was left without real money', () => {
    expect(closingSummary([line('Efectivo', 0n), line('Nequi', null)])).toEqual({ text: 'Nequi: Sin anotar', warns: false });
  });

  it('says when no real money was noted', () => {
    expect(closingSummary([line('Efectivo', null), line('Nequi', null)])).toEqual({ text: 'No se anotó la plata real', warns: false });
  });
});

describe('deleting a reconciliation (issue 333)', () => {
  it('is allowed while it is open', () => {
    expect(planDeletion({ status: 'OPEN', opening: false })).toEqual({ ok: true });
  });

  it('is refused once it is closed', () => {
    expect(planDeletion({ status: 'CLOSED', opening: false })).toEqual({ ok: false, errors: ['La conciliación ya está cerrada: no se borra.'] });
  });

  it('is refused for the one of the opening balances', () => {
    expect(planDeletion({ status: 'OPEN', opening: true })).toEqual({ ok: false, errors: ['La conciliación de los saldos iniciales no se borra.'] });
  });

  it('is refused when it does not exist', () => {
    expect(planDeletion(null)).toEqual({ ok: false, errors: ['La conciliación no existe.'] });
  });
});
