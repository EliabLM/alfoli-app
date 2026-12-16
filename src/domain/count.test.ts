import { describe, expect, it } from 'vitest';
import { countedCashCheck, countedCashMessage, planCountedCash } from './count';
import type { MoneyAccount } from './accounts';
import type { Fund } from './funds';
import type { Entry } from './ledger';

const fund = (id: string, name: string, kind: Fund['kind']): Fund => ({ id, name, kind, active: true, restricted: false });
const general = fund('f-gn', 'General', 'GENERAL');
const temple = fund('f-te', 'Protemplo', 'REGULAR');
const funds = [general, temple];

const TITHE = { fundId: general.id, incomeClass: 'TITHE' } as const;
const OFFERING = { fundId: general.id, incomeClass: 'OFFERING' } as const;
const TEMPLE = { fundId: temple.id, incomeClass: null };

const accounts: MoneyAccount[] = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true },
  { id: 'a-nt', name: 'Nequi del tesorero', kind: 'REGULAR', active: true },
  { id: 'a-np', name: 'Nequi del pastor', kind: 'REGULAR', active: true },
];

const meeting = { id: 'c-1', status: 'OPEN' as const, meetingDate: '2026-12-06', fortnight: '2026-11-30' };

const NEQUI = { accountId: 'a-nt' };
const PASTOR_NEQUI = { accountId: 'a-np' };

let sequence = 0;
const entry = (extra: Partial<Entry> = {}): Entry => ({
  id: `e-${++sequence}`,
  type: 'INCOME',
  date: '2026-12-04',
  concept: 'Movimiento de prueba',
  amount: 1_000_000n,
  ...OFFERING,
  accountId: 'a-ef',
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date(Date.UTC(2026, 11, 4, 15, 0, sequence)),
  reconciliationId: null,
  ...extra,
});

describe('countedCashCheck (spec 128, stories 1 to 9)', () => {
  const pending = [
    entry({ ...TITHE, memberId: 'm-1', amount: 80_000_000n }),
    entry({ concept: 'Ofrenda suelta', amount: 48_600_000n }),
    entry({ concept: 'Ofrenda Ferretería de Prueba', amount: 30_000_000n }),
    entry({ concept: 'Venta de empanadas', ...TEMPLE, amount: 12_000_000n }),
  ];
  const check = (counted: bigint | null, entries: Entry[] = pending) => countedCashCheck(funds, entries, counted, accounts);

  it('squares when the bills are what was recorded in cash, of any fund', () => {
    expect(check(170_600_000n)).toMatchObject({
      counted: 170_600_000n,
      envelopes: 80_000_000n,
      offerings: 78_600_000n,
      others: { total: 12_000_000n, names: ['Venta de empanadas · Protemplo'] },
      reversals: 0n,
      registered: 170_600_000n,
      status: 'SQUARE',
      difference: 0n,
    });
  });

  it('says how much is missing to record when more bills were counted', () => {
    expect(check(175_600_000n)).toMatchObject({ status: 'MISSING', difference: 5_000_000n });
  });

  it('says how much is extra when more was recorded than counted', () => {
    expect(check(168_600_000n)).toMatchObject({ status: 'EXTRA', difference: -2_000_000n });
  });

  it.each([null, 0n])('shows no difference with the counted cash at %s', (counted) => {
    expect(check(counted)).toMatchObject({ status: 'UNNOTED', difference: null, registered: 170_600_000n });
  });

  it('puts the cash offerings of the book with the ones a count recorded before (issue 335)', () => {
    const fromBook = entry({ concept: 'Ofrenda del culto', amount: 2_000_000n });

    expect(check(170_600_000n, [...pending, fromBook])).toMatchObject({
      offerings: 80_600_000n,
      others: { total: 12_000_000n, names: ['Venta de empanadas · Protemplo'] },
      registered: 172_600_000n,
      status: 'EXTRA',
      difference: -2_000_000n,
    });
  });

  it('takes away the cash incomes reversed, and leaves out what is not a cash income', () => {
    const extra = [
      entry({ type: 'REVERSAL', reversedType: 'INCOME', amount: 1_000_000n }),
      entry({ type: 'REVERSAL', reversedType: 'INCOME', ...NEQUI, amount: 900_000n }),
      entry({ type: 'REVERSAL', reversedType: 'EXPENSE', amount: 800_000n }),
      entry(NEQUI),
      entry(PASTOR_NEQUI),
      entry({ type: 'EXPENSE' }),
      entry({ type: 'OPENING_BALANCE' }),
      entry({ type: 'ACCOUNT_TRANSFER', toAccountId: 'a-nt' }),
    ];

    expect(check(170_600_000n, [...pending, ...extra])).toMatchObject({
      reversals: -1_000_000n,
      registered: 169_600_000n,
      status: 'MISSING',
      difference: 1_000_000n,
    });
  });

  it('compares only with the account Efectivo: what arrived in any digital account is left out', () => {
    const digital = [entry({ ...NEQUI, amount: 7_000_000n }), entry({ ...PASTOR_NEQUI, ...TITHE, amount: 9_000_000n })];

    expect(check(170_600_000n, [...pending, ...digital])).toMatchObject({ registered: 170_600_000n, status: 'SQUARE' });
  });

  it.each([
    [null, 'Anote el efectivo contado'],
    [170_600_000n, 'Cuadra'],
    [175_600_000n, 'Faltan $50.000 por registrar'],
    [168_600_000n, 'Sobran $20.000'],
  ])('says it in words: %s', (counted, title) => {
    expect(countedCashMessage(check(counted)).title).toBe(title);
  });
});

describe('planCountedCash', () => {
  it('reads the total of bills in whole pesos', () => {
    expect(planCountedCash(meeting, '1.756.000')).toEqual({ ok: true, amount: 175_600_000n });
  });

  it.each(['', '0', '$ 0'])('asks for the total when it is %j', (typed) => {
    expect(planCountedCash(meeting, typed)).toEqual({ ok: false, errors: ['Escriba el total de billetes.'] });
  });

  it('rejects what is not an amount', () => {
    expect(planCountedCash(meeting, '12,5')).toMatchObject({ ok: false });
  });

  it('is not noted in a closed one, nor in the one of the opening balances', () => {
    expect(planCountedCash({ ...meeting, status: 'CLOSED' }, '1.000')).toMatchObject({ ok: false });
    expect(planCountedCash(null, '1.000')).toMatchObject({ ok: false });
    expect(planCountedCash({ ...meeting, opening: true }, '1.000')).toEqual({
      ok: false,
      errors: ['La conciliación de los saldos iniciales no tiene conteo.'],
    });
  });
});
