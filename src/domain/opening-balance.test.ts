import { describe, expect, it } from 'vitest';
import { describeAction, describeChanges } from './audit';
import type { Fund } from './funds';
import { entryInput, ledger, planDelete, planEdit, planReversal, type Entry } from './ledger';
import { isLateEntry, minutesTotals } from './minutes';
import { openingBalanceSheet, planOpeningBalances, planOpenOpening } from './opening-balance';
import { accountDifferences, planClose, reconciliationName, skippedFortnights, type ChurchPerson, type NotedMoney } from './reconciliation';
import { takenTithes } from './tithe-of-tithes';

const fund = (id: string, name: string, extra: Partial<Fund> = {}): Fund => ({
  id,
  name,
  kind: 'REGULAR',
  active: true,
  restricted: false,
  ...extra,
});
const general = fund('f-gn', 'General', { kind: 'GENERAL' });
const children = fund('f-gi', 'Gabinete infantil');
const building = fund('f-pt', 'Protemplo', { restricted: true });
const old = fund('f-old', 'Fondo viejo', { active: false });
const funds = [general, children, building, old];

const cash = { id: 'a-ef', name: 'Efectivo', kind: 'CASH' as const, active: true };
const nequi = { id: 'a-nt', name: 'Nequi del tesorero', kind: 'REGULAR' as const, active: true };
const pastorNequi = { id: 'a-np', name: 'Nequi del pastor', kind: 'REGULAR' as const, active: true };
const closedAccount = { id: 'a-old', name: 'Cuenta vieja', kind: 'REGULAR' as const, active: false };
const accounts = [cash, nequi, pastorNequi, closedAccount];

let sequence = 0;
const opening = (fundId: string, accountId: string, amount: bigint, extra: Partial<Entry> = {}): Entry => ({
  id: `e-${++sequence}`,
  type: 'OPENING_BALANCE',
  date: '2026-12-27',
  concept: 'Saldo inicial',
  amount,
  fundId,
  accountId,
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date('2027-01-03T15:00:00Z'),
  reconciliationId: null,
  ...extra,
});

const meeting = { id: 'r-1', status: 'OPEN' as const, meetingDate: '2027-01-03', fortnight: '2026-12-31', opening: true };
const line = (fundId: string, accountId: string, amount: string) => ({ fundId, accountId, amount });
const plan = (balances: ReturnType<typeof line>[], entries: Entry[] = [], date = '2026-12-27', on = meeting) =>
  planOpeningBalances(funds, on, entries, { date, balances }, accounts);
const openingIn = (fundId: string, accountId: string, amount: bigint, extra: Partial<Entry> = {}): Entry =>
  opening(fundId, accountId === cash.id ? 'CASH' : 'TRANSFER', amount, { accountId, ...extra });

describe('opening balances of a deactivated fund (issue 225)', () => {
  const refusal = { ok: false, errors: ['El fondo «Fondo viejo» está desactivado. Reactívelo para cambiar este movimiento.'] };

  it('refuses correcting or removing the one it has, because its balance would change', () => {
    const loaded = openingIn(old.id, cash.id, 5_000_000n);
    expect(plan([line(old.id, cash.id, '60.000')], [loaded])).toEqual(refusal);
    expect(plan([line(old.id, cash.id, '')], [loaded])).toEqual(refusal);
  });

  it('allows changing only its date, and the balances of other funds sent along', () => {
    const loaded = openingIn(old.id, cash.id, 5_000_000n);
    expect(plan([line(old.id, cash.id, '50.000'), line(general.id, cash.id, '80.000')], [loaded], '2026-12-20')).toMatchObject({
      ok: true,
      update: [{ next: { fundId: old.id, date: '2026-12-20' } }],
      create: [{ fundId: general.id }],
    });
  });
});

describe('planOpenOpening', () => {
  it('opens the first reconciliation of the church, with the fortnight of the others and its own title', () => {
    expect(planOpenOpening([], new Date('2027-01-03T20:00:00Z'))).toEqual({
      ok: true,
      reconciliation: { meetingDate: '2027-01-03', fortnight: '2026-12-31', title: 'Saldos iniciales', opening: true },
    });
  });

  it('refuses once the church has any reconciliation, open or closed', () => {
    for (const status of ['OPEN', 'CLOSED'] as const) {
      expect(planOpenOpening([{ status }], new Date('2027-01-03T20:00:00Z'))).toEqual({
        ok: false,
        errors: ['Los saldos iniciales son la primera conciliación: ya no se pueden cargar.'],
      });
    }
  });
});

describe('planOpeningBalances', () => {
  it('makes one entry per fund and account with money, and none for what is empty or zero', () => {
    const result = plan([
      line(general.id, cash.id, '1.200.000'),
      line(general.id, nequi.id, ''),
      line(children.id, cash.id, '0'),
      line(building.id, nequi.id, '350.000'),
      line(building.id, pastorNequi.id, '80.000'),
    ]);

    expect(result).toMatchObject({ ok: true, update: [], remove: [] });
    expect(result.ok && result.create).toEqual([
      expect.objectContaining({
        type: 'OPENING_BALANCE',
        date: '2026-12-27',
        concept: 'Saldo inicial',
        amount: 120_000_000n,
        fundId: general.id,
        accountId: cash.id,
        memberId: null,
        ministryId: null,
      }),
      expect.objectContaining({ amount: 35_000_000n, fundId: building.id, accountId: nequi.id }),
      expect.objectContaining({ amount: 8_000_000n, fundId: building.id, accountId: pastorNequi.id }),
    ]);
  });

  it('on saving again corrects what changed, removes what was emptied and leaves the rest', () => {
    const inCash = openingIn(general.id, cash.id, 100_000n);
    const inNequi = openingIn(general.id, nequi.id, 200_000n);
    const inPastorNequi = openingIn(general.id, pastorNequi.id, 500_000n);
    const untouched = openingIn(old.id, cash.id, 400_000n);

    const result = plan(
      [line(general.id, cash.id, '1.500'), line(general.id, nequi.id, ''), line(general.id, pastorNequi.id, '5.000')],
      [inCash, inNequi, inPastorNequi, untouched],
    );

    expect(result.ok && result.create).toEqual([]);
    expect(result.ok && result.update).toEqual([{ current: inCash, next: expect.objectContaining({ amount: 150_000n }) }]);
    expect(result.ok && result.remove).toEqual([inNequi]);
  });

  it('moves every balance to the new date of the saldos', () => {
    const inCash = openingIn(general.id, cash.id, 100_000n);

    const result = plan([line(general.id, cash.id, '1.000')], [inCash], '2027-01-03');

    expect(result.ok && result.update).toEqual([{ current: inCash, next: expect.objectContaining({ date: '2027-01-03' }) }]);
  });

  it('refuses a date after the meeting or that is not a date', () => {
    expect(plan([], [], '2027-01-04')).toEqual({ ok: false, errors: ['La fecha de los saldos no puede ser posterior a la reunión.'] });
    expect(plan([], [], '2026-02-30')).toEqual({ ok: false, errors: ['La fecha no es válida.'] });
  });

  it('refuses an amount that is not whole pesos, an unknown or inactive fund and a repeated line', () => {
    expect(plan([line(general.id, pastorNequi.id, '10,5')])).toEqual({
      ok: false,
      errors: ['General, Nequi del pastor: El monto debe ser en pesos enteros, como 150.000.'],
    });
    expect(plan([line('f-of-another-church', cash.id, '10')])).toEqual({ ok: false, errors: ['El fondo no existe.'] });
    expect(plan([line(old.id, cash.id, '10')])).toEqual({
      ok: false,
      errors: ['El fondo «Fondo viejo» está inactivo: actívelo o elija otro.'],
    });
    expect(plan([line(general.id, cash.id, '10'), line(general.id, cash.id, '20')])).toMatchObject({ ok: false });
  });

  it('refuses an account that is not of the church, and new money in a deactivated one', () => {
    expect(plan([line(general.id, 'a-of-another-church', '10')])).toEqual({ ok: false, errors: ['La cuenta no existe.'] });
    expect(plan([line(general.id, closedAccount.id, '10')])).toEqual({
      ok: false,
      errors: ['La cuenta «Cuenta vieja» está desactivada: reactívela o elija otra.'],
    });
  });

  it('keeps the money of the one it has in a deactivated account, though its date can change (issue 318)', () => {
    const loaded = openingIn(general.id, closedAccount.id, 1_000n);
    const refusal = { ok: false, errors: ['La cuenta «Cuenta vieja» está desactivada. Reactívela para cambiar este movimiento.'] };
    expect(plan([line(general.id, closedAccount.id, '20')], [loaded])).toEqual(refusal);
    expect(plan([line(general.id, closedAccount.id, '')], [loaded])).toEqual(refusal);
    expect(plan([line(general.id, closedAccount.id, '10')], [loaded], '2026-12-20')).toMatchObject({ ok: true });
  });

  it('is only for the opening reconciliation while it is open', () => {
    expect(plan([], [], '2026-12-27', { ...meeting, opening: false })).toEqual({
      ok: false,
      errors: ['Los saldos iniciales solo se cargan en la primera conciliación.'],
    });
    const nothing = { date: '2026-12-27', balances: [] };
    expect(planOpeningBalances(funds, { ...meeting, status: 'CLOSED' }, [], nothing, accounts)).toEqual({
      ok: false,
      errors: ['La conciliación ya está cerrada: no se reabre.'],
    });
    expect(planOpeningBalances(funds, null, [], nothing, accounts)).toMatchObject({ ok: false });
  });
});

describe('openingBalanceSheet', () => {
  it('adds up the balances by fund and account, with a line for every active fund and a column for every active account', () => {
    const entries = [openingIn(general.id, cash.id, 100n), openingIn(general.id, pastorNequi.id, 200n), openingIn(old.id, cash.id, 400n)];
    const none = { 'a-ef': 0n, 'a-nt': 0n, 'a-np': 0n };

    expect(openingBalanceSheet(funds, entries, accounts)).toEqual({
      date: '2026-12-27',
      accounts: [cash, nequi, pastorNequi],
      lines: [
        { fundId: old.id, name: 'Fondo viejo', balances: { ...none, 'a-ef': 400n }, total: 400n },
        { fundId: children.id, name: 'Gabinete infantil', balances: none, total: 0n },
        { fundId: general.id, name: 'General', balances: { ...none, 'a-ef': 100n, 'a-np': 200n }, total: 300n },
        { fundId: building.id, name: 'Protemplo', balances: none, total: 0n },
      ],
      totals: { byAccount: { 'a-ef': 500n, 'a-nt': 0n, 'a-np': 200n }, total: 700n },
    });
  });

  it('keeps the column of a deactivated account that has a balance loaded', () => {
    const sheet = openingBalanceSheet(funds, [openingIn(general.id, closedAccount.id, 10n)], accounts);

    expect(sheet).toMatchObject({ accounts: [cash, nequi, pastorNequi, closedAccount], totals: { total: 10n } });
  });

  it('has no date while nothing is loaded', () => {
    expect(openingBalanceSheet(funds, [], accounts).date).toBeNull();
  });
});

describe('opening balances in the book', () => {
  const entries = [opening(general.id, 'a-ef', 100_000n), opening(building.id, 'a-nt', 50_000n)];

  it('add to the balances of fund and account without counting as income or expense', () => {
    const accounts = [
      { id: 'a-ef', name: 'Efectivo', kind: 'CASH' as const, active: true },
      { id: 'a-nt', name: 'Nequi del tesorero', kind: 'REGULAR' as const, active: true },
    ];
    const book = ledger(funds, entries, { accounts });

    expect(book.total).toBe(150_000n);
    expect(book.byAccount).toEqual([
      { accountId: 'a-ef', name: 'Efectivo', active: true, balance: 100_000n },
      { accountId: 'a-nt', name: 'Nequi del tesorero', active: true, balance: 50_000n },
    ]);
    expect(book.rows[0]).toMatchObject({ income: null, expense: null, net: 100_000n, transfer: null });
  });

  it('are compared with the real money like any other balance', () => {
    const noted: NotedMoney = { [cash.id]: { amount: 90_000n, note: 'Faltó un billete' } };

    expect(accountDifferences(entries, accounts, noted)[0]).toMatchObject({ expected: 100_000n, difference: -10_000n });
  });

  it('are not tithes: nothing goes to the Diezmo de diezmos', () => {
    expect(takenTithes(entries)).toBe(0n);
  });

  it('show in the minutes as the balance left, not as income of the fortnight', () => {
    expect(minutesTotals(funds, entries, entries, accounts).total).toEqual({ income: 0n, expense: 0n, balance: 150_000n });
  });

  it('are never marked as late, whatever their date', () => {
    expect(isLateEntry({ type: 'OPENING_BALANCE', date: '2026-11-01' }, '2026-12-31')).toBe(false);
    expect(isLateEntry({ type: 'INCOME', date: '2026-11-01' }, '2026-12-31')).toBe(true);
  });

  it('are not edited from the book: they are corrected in their reconciliation', () => {
    const catalogs = { funds, accounts: [], members: [], ministries: [], lineItems: [] };

    expect(planEdit(catalogs, entries[0], entryInput(entries[0]))).toEqual({
      ok: false,
      errors: ['Un saldo inicial no se edita aquí: corríjalo en la conciliación.'],
    });
  });

  it('once reconciled are not deleted, only reversed', () => {
    const reconciled = { ...entries[0], reconciliationId: 'r-1' };

    expect(planDelete(reconciled)).toMatchObject({ ok: false });
    expect(planReversal([reconciled], reconciled, { reason: 'Se anotó de más', date: '2027-01-10' })).toMatchObject({
      ok: true,
      entry: { type: 'REVERSAL', reversedType: 'OPENING_BALANCE' },
    });
    const reversal = opening(general.id, 'a-ef', 100_000n, { type: 'REVERSAL', reversedType: 'OPENING_BALANCE' });
    const book = ledger(funds, [reconciled, reversal]);
    expect(book.total).toBe(0n);
    expect(book.rows[1]).toMatchObject({ income: null, expense: null, net: -100_000n });
  });
});

describe('closing the opening reconciliation', () => {
  const people: ChurchPerson[] = [{ userId: 'u-1', name: 'Tesorera de Prueba', role: 'TREASURER' }];
  const entries = [opening(general.id, 'a-ef', 100_000n)];
  const money = { amount: 90_000n, note: null };

  const all = { [cash.id]: money, [nequi.id]: { amount: 0n, note: null }, [pastorNequi.id]: { amount: 0n, note: null } };

  it('asks for the real money of every account first: after it, the difference could not be noted', () => {
    for (const noted of [{}, { [cash.id]: money }, { [cash.id]: money, [nequi.id]: money }]) {
      expect(planClose(meeting, entries, people, ['u-1'], noted, accounts)).toEqual({
        ok: false,
        errors: ['Antes de cerrar los saldos iniciales, anote la plata real de cada cuenta.'],
      });
    }
  });

  it('closes with a difference, with or without a note, without asking for a deactivated account with nothing', () => {
    expect(planClose(meeting, entries, people, ['u-1'], all, accounts)).toMatchObject({ ok: true, entryIds: [entries[0].id] });
  });

  it('leaves the other reconciliations as they were: the real money is optional', () => {
    expect(planClose({ status: 'OPEN', fortnight: '2026-12-31' }, entries, people, ['u-1'], {}, accounts)).toMatchObject({ ok: true });
  });

  it('is named «saldos iniciales»; the others, by their fortnight', () => {
    expect(reconciliationName({ opening: true, fortnight: '2026-12-31' })).toBe('saldos iniciales');
    expect(reconciliationName({ opening: false, fortnight: '2026-12-31' })).toBe('quincena del 31 de diciembre');
  });
});

describe('opening balances in the audit log', () => {
  it('reads as a saldo inicial', () => {
    expect(describeAction({ action: 'entry.created', after: { type: 'OPENING_BALANCE' } }).sentence).toBe('registró un saldo inicial');
    expect(describeChanges(null, { type: 'OPENING_BALANCE', opening: true }, {})).toEqual([
      { field: 'Tipo', before: null, after: 'Saldo inicial' },
      { field: 'Saldos iniciales', before: null, after: 'Sí' },
    ]);
  });
});

describe('the fortnight of the opening reconciliation (issue #76)', () => {
  const people: ChurchPerson[] = [{ userId: 'u-1', name: 'Tesorera', role: 'TREASURER' }];
  const nothing = { amount: 0n, note: null };
  const noted: NotedMoney = { [cash.id]: nothing, [nequi.id]: nothing, [pastorNequi.id]: nothing };
  const current = { status: 'OPEN' as const, opening: true, meetingDate: '2026-12-07', fortnight: '2026-11-30' };
  const close = (entries: Entry[]) => planClose(current, entries, people, ['u-1'], noted, accounts);

  it('is the one of the date of the balances, not of the day they are loaded', () => {
    const entries = [opening(general.id, 'a-ef', 1n, { date: '2026-10-05' })];

    expect(close(entries)).toMatchObject({ ok: true, fortnight: '2026-09-30', balancesDate: '2026-10-05' });
  });

  it('follows the latest date when the balances do not share it, as the form shows it', () => {
    const entries = [
      opening(general.id, 'a-ef', 1n, { date: '2026-10-05' }),
      opening(children.id, 'a-ef', 1n, { date: '2026-10-20' }),
    ];

    expect(close(entries)).toMatchObject({ fortnight: '2026-10-15', balancesDate: '2026-10-20' });
  });

  it('stays the one of the meeting when no balance was loaded', () => {
    expect(close([])).toMatchObject({ ok: true, fortnight: '2026-11-30', balancesDate: null });
  });

  it('does not move in any other reconciliation', () => {
    const entries = [opening(general.id, 'a-ef', 1n, { date: '2026-10-05' })];

    expect(planClose({ ...current, opening: false }, entries, people, ['u-1'])).toMatchObject({
      fortnight: '2026-11-30',
      balancesDate: null,
    });
  });

  it('is where the skipped fortnights are counted from', () => {
    const result = close([opening(general.id, 'a-ef', 1n, { date: '2026-10-05' })]);
    const fortnight = result.ok ? result.fortnight : '';

    expect(skippedFortnights([{ status: 'CLOSED', fortnight }], '2026-12-07')).toEqual([
      '2026-10-15',
      '2026-10-31',
      '2026-11-15',
    ]);
  });
});
