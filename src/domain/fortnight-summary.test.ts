import { describe, expect, it } from 'vitest';
import { fortnightSummary } from './fortnight-summary';
import type { Fund } from './funds';
import type { Entry } from './ledger';

const fund = (id: string, name: string, kind: Fund['kind']): Fund => ({ id, name, kind, active: true, restricted: false });
/** Tithes and offerings live together in it: the class of the income tells them apart (issue #162). */
const general = fund('f-gn', 'General', 'GENERAL');
const temple = fund('f-te', 'Protemplo', 'REGULAR');
const titheOfTithes = fund('f-dd', 'Diezmo de diezmos', 'TITHE_OF_TITHES');
const funds = [general, temple, titheOfTithes];

let sequence = 0;
const entry = (extra: Partial<Entry> = {}): Entry => ({
  id: `e-${++sequence}`,
  type: 'INCOME',
  date: '2026-11-30',
  concept: 'Movimiento de prueba',
  amount: 100n,
  fundId: general.id,
  incomeClass: 'OFFERING',
  accountId: 'a-ef',
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date(Date.UTC(2026, 11, 4, 15, 0, sequence)),
  reconciliationId: null,
  looseCashOfId: null,
  ...extra,
});

const pesos = (amount: number) => BigInt(amount) * 100n;
const tithe = (amount: number, extra: Partial<Entry> = {}) => entry({ incomeClass: 'TITHE', amount: pesos(amount), ...extra });
const offering = (amount: number, extra: Partial<Entry> = {}) => entry({ amount: pesos(amount), ...extra });
const opening = (fundId: string, amount: number, extra: Partial<Entry> = {}) =>
  entry({ type: 'OPENING_BALANCE', fundId, incomeClass: null, amount: pesos(amount), ...extra });

const closed = { fortnight: '2026-11-15', opening: false };

describe('fortnightSummary (spec 128, stories 25 to 34)', () => {
  it('without a previous closing adds up tithes and offerings, in cash and by transfer, anonymous ones included', () => {
    const entries = [
      tithe(700_000),
      tithe(130_000, { anonymous: true }),
      tithe(250_000, { accountId: 'a-nt' }),
      offering(60_000),
      offering(15_000),
      offering(45_000, { accountId: 'a-nt' }),
    ];

    expect(fortnightSummary(funds, entries, null)).toEqual({
      tithes: pesos(1_080_000),
      offerings: pesos(120_000),
      fortnight: pesos(1_200_000),
      previous: { balance: 0n, closed: null },
      total: pesos(1_200_000),
    });
  });

  it('leaves out what is neither a tithe nor an offering: other funds, expenses and transfers between funds', () => {
    const entries = [
      tithe(100_000),
      offering(40_000),
      entry({ fundId: temple.id, incomeClass: null, amount: pesos(70_000) }),
      entry({ type: 'EXPENSE', incomeClass: null, amount: pesos(15_000) }),
      entry({ type: 'FUND_TRANSFER', incomeClass: null, toFundId: titheOfTithes.id, amount: pesos(10_000) }),
    ];

    expect(fortnightSummary(funds, entries, null)).toMatchObject({
      tithes: pesos(100_000),
      offerings: pesos(40_000),
      fortnight: pesos(140_000),
    });
  });

  it('the previous balance is the fund General as the last closing left it, in every account', () => {
    const taken = { reconciliationId: 'c-1' };
    const entries = [
      tithe(500_000, taken),
      offering(200_000, { ...taken, accountId: 'a-nt' }),
      entry({ ...taken, type: 'EXPENSE', incomeClass: null, amount: pesos(30_000) }),
      // What the closing moved to the Diezmo de diezmos is no longer of the fund General.
      entry({ ...taken, type: 'FUND_TRANSFER', incomeClass: null, toFundId: titheOfTithes.id, amount: pesos(50_000) }),
      entry({ ...taken, fundId: temple.id, incomeClass: null, amount: pesos(900_000) }),
      // Pending: of this fortnight, not of the previous balance.
      tithe(10_000),
    ];

    expect(fortnightSummary(funds, entries, closed)).toEqual({
      tithes: pesos(10_000),
      offerings: 0n,
      fortnight: pesos(10_000),
      previous: { balance: pesos(620_000), closed },
      total: pesos(630_000),
    });
  });

  it('without a closed reconciliation the previous balance is the opening balances of the fund General', () => {
    const entries = [opening(general.id, 300_000), opening(general.id, 80_000, { accountId: 'a-nt' }), opening(temple.id, 999_000)];

    expect(fortnightSummary(funds, entries, null)).toMatchObject({
      tithes: 0n,
      offerings: 0n,
      previous: { balance: pesos(380_000), closed: null },
      total: pesos(380_000),
    });
  });

  it('with nothing it is all zero', () => {
    expect(fortnightSummary(funds, [], null)).toEqual({
      tithes: 0n,
      offerings: 0n,
      fortnight: 0n,
      previous: { balance: 0n, closed: null },
      total: 0n,
    });
  });

  it('a reversal taken in this reconciliation takes away from its line, and not from the previous balance', () => {
    const taken = { reconciliationId: 'c-1' };
    const reversed = tithe(60_000, taken);
    const given = offering(25_000, taken);
    const reversal = (original: Entry) =>
      entry({
        type: 'REVERSAL',
        reversedType: 'INCOME',
        reversesId: original.id,
        fundId: original.fundId,
        incomeClass: original.incomeClass,
        accountId: original.accountId,
        amount: original.amount,
      });
    const entries = [reversed, given, reversal(reversed), reversal(given), tithe(100_000), offering(40_000)];

    expect(fortnightSummary(funds, entries, closed)).toMatchObject({
      tithes: pesos(40_000),
      offerings: pesos(15_000),
      fortnight: pesos(55_000),
      previous: { balance: pesos(85_000) },
      total: pesos(140_000),
    });
  });
});
