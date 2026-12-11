import { describe, expect, it } from 'vitest';
import type { MoneyAccount } from './accounts';
import type { Fund } from './funds';
import type { Entry } from './ledger';
import { planTitheAdjustment, planTitheTransfer, titheOfTithes, titheTotals, titheTransferSummary } from './tithe-of-tithes';

const fund = (id: string, kind: Fund['kind']): Fund => ({ id, name: id, kind, active: true, restricted: false });
/** Tithes and offerings live together in the fund General: the class of the income tells them apart (issue 162). */
const funds = [fund('general', 'GENERAL'), fund('protemplo', 'REGULAR'), fund('ddd', 'TITHE_OF_TITHES')];
const OFFERING = { incomeClass: 'OFFERING' } as const;
const accounts: MoneyAccount[] = [
  { id: 'efectivo', name: 'Efectivo', kind: 'CASH', active: true },
  { id: 'nequi-tesorero', name: 'Nequi del tesorero', kind: 'REGULAR', active: true },
  { id: 'nequi-pastor', name: 'Nequi del pastor', kind: 'REGULAR', active: true },
];

let sequence = 0;
const entry = (over: Partial<Entry>): Entry => ({
  id: `e${(sequence += 1)}`,
  type: 'INCOME',
  date: '2026-12-04',
  concept: 'Diezmo',
  amount: 100_000_00n,
  fundId: 'general',
  incomeClass: 'TITHE',
  accountId: 'efectivo',
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date('2026-12-04T12:00:00Z'),
  reconciliationId: null,
  ...over,
});

const meeting = { status: 'OPEN' as const, meetingDate: '2026-12-06' };

describe('titheOfTithes', () => {
  it('is 10 % truncated to thousands: 12.345.678 give 1.234.000 (issue 167)', () => {
    expect(titheOfTithes(12_345_678_00n)).toBe(1_234_000_00n);
  });

  it('truncates, never rounds up', () => {
    expect(titheOfTithes(99_999_00n)).toBe(9_000_00n);
  });

  it('is zero with no tithes and with less than 10.000 pesos of tithes', () => {
    expect(titheOfTithes(0n)).toBe(0n);
    expect(titheOfTithes(9_999_99n)).toBe(0n);
    expect(titheOfTithes(10_000_00n)).toBe(1_000_00n);
  });

  it('does not lose precision with the largest amounts of the book', () => {
    expect(titheOfTithes(999_999_999_999_99n)).toBe(99_999_999_000_00n);
  });
});

describe('the proposal with anonymous tithes and a reversal (issue 167)', () => {
  it('is 10 % of the tithes net of the reversal, anonymous ones included, truncated to thousands', () => {
    const entries = [
      entry({ amount: 1_234_500_00n, memberId: 'm-1' }),
      entry({ amount: 345_600_00n, anonymous: true }),
      entry({ amount: 120_000_00n, type: 'REVERSAL', reversedType: 'INCOME', reversesId: 'old' }),
      entry({ amount: 900_000_00n, ...OFFERING }),
    ];

    expect(titheTransferSummary(funds, entries, null)).toMatchObject({ tithes: 1_460_100_00n, proposal: 146_000_00n });
  });
});

describe('titheTransferSummary', () => {
  it('adds up the tithes in every account and takes 10 % of the total, not of each one', () => {
    const entries = [entry({ amount: 15_000_00n }), entry({ amount: 15_000_00n, accountId: 'nequi-tesorero' })];

    expect(titheTransferSummary(funds, entries, null)).toEqual({
      tithes: 30_000_00n,
      proposal: 3_000_00n,
      amount: 3_000_00n,
      adjusted: false,
    });
  });

  it('leaves out offerings, expenses, incomes of another fund and what an earlier reconciliation took', () => {
    const entries = [
      entry({ amount: 200_000_00n }),
      entry({ amount: 70_000_00n, fundId: 'protemplo', incomeClass: null }),
      entry({ amount: 50_000_00n, ...OFFERING }),
      entry({ amount: 30_000_00n, type: 'EXPENSE' }),
      entry({ amount: 900_000_00n, reconciliationId: 'anterior' }),
    ];

    expect(titheTransferSummary(funds, entries, null)).toMatchObject({ tithes: 200_000_00n, proposal: 20_000_00n });
  });

  it('keeps the amount the treasurer chose, zero included', () => {
    expect(titheTransferSummary(funds, [entry({})], 0n)).toMatchObject({ proposal: 10_000_00n, amount: 0n, adjusted: true });
  });
});

describe('planTitheAdjustment', () => {
  const adjust = (amount: string, stored: bigint | null = null) =>
    planTitheAdjustment(meeting, funds, [entry({ amount: 123_456_00n })], stored, amount);

  it('takes another amount, also zero or more than the proposal', () => {
    expect(adjust('10.000')).toEqual({ ok: true, stored: 10_000_00n, before: 12_000_00n, after: 10_000_00n, proposal: 12_000_00n });
    expect(adjust('0')).toMatchObject({ ok: true, stored: 0n, after: 0n });
    expect(adjust('20.000')).toMatchObject({ ok: true, stored: 20_000_00n });
  });

  it('follows the proposal again when it is the amount typed', () => {
    expect(adjust('12.000', 0n)).toEqual({ ok: true, stored: null, before: 0n, after: 12_000_00n, proposal: 12_000_00n });
  });

  it('rejects what is not whole pesos and a closed reconciliation', () => {
    expect(adjust('')).toMatchObject({ ok: false });
    expect(adjust('12,5')).toMatchObject({ ok: false });
    expect(planTitheAdjustment({ status: 'CLOSED' }, funds, [], null, '0')).toMatchObject({ ok: false });
    expect(planTitheAdjustment(null, funds, [], null, '0')).toMatchObject({ ok: false });
  });
});

describe('planTitheTransfer', () => {
  it('moves the proposal from the tithes to the Diezmo de diezmos, dated the day of the meeting', () => {
    const planned = planTitheTransfer(funds, [entry({ amount: 123_456_00n })], meeting, null, accounts);

    expect(planned).toMatchObject({
      ok: true,
      amount: 12_000_00n,
      proposal: 12_000_00n,
      entry: {
        type: 'FUND_TRANSFER',
        date: '2026-12-06',
        concept: 'Traslado al Diezmo de diezmos',
        amount: 12_000_00n,
        fundId: 'general',
        toFundId: 'ddd',
        accountId: 'efectivo',
      },
    });
  });

  it('moves the adjusted amount', () => {
    expect(planTitheTransfer(funds, [entry({})], meeting, 4_000_00n, accounts)).toMatchObject({
      amount: 4_000_00n,
      proposal: 10_000_00n,
      entry: { amount: 4_000_00n },
    });
  });

  it('records no transfer when it is zero', () => {
    expect(planTitheTransfer(funds, [entry({})], meeting, 0n, accounts)).toMatchObject({ ok: true, amount: 0n, entry: null });
    expect(planTitheTransfer(funds, [], meeting, null, accounts)).toMatchObject({ ok: true, amount: 0n, entry: null });
  });

  it('moves nothing apart when the distribution already moves money to the Diezmo de diezmos (issue 165)', () => {
    const fromDistribution = [
      { ...entry({ type: 'FUND_TRANSFER', incomeClass: null, amount: 9_000_00n, toFundId: 'ddd' }), distributionLineId: 'l-dd' },
      { ...entry({ type: 'FUND_TRANSFER', incomeClass: null, amount: 1_000_00n, toFundId: 'ddd', accountId: 'nequi-pastor' }), distributionLineId: 'l-dd' },
      { ...entry({ type: 'EXPENSE', incomeClass: null, amount: 5_000_00n }), distributionLineId: 'l-rent' },
    ];

    expect(planTitheTransfer(funds, [entry({})], meeting, null, accounts, fromDistribution)).toEqual({
      ok: true,
      amount: 10_000_00n,
      proposal: 10_000_00n,
      entry: null,
    });
  });

  it('moves the proposal as before when the line of the distribution is in zero or was taken out', () => {
    const rent = [{ ...entry({ type: 'EXPENSE', incomeClass: null, amount: 5_000_00n }), distributionLineId: 'l-rent' }];

    expect(planTitheTransfer(funds, [entry({})], meeting, null, accounts, rent)).toMatchObject({ amount: 10_000_00n, entry: { amount: 10_000_00n } });
  });

  it('takes the account where most of the tithes came, among all of them', () => {
    const entries = [
      entry({ amount: 40_000_00n }),
      entry({ amount: 30_000_00n, accountId: 'nequi-tesorero' }),
      entry({ amount: 50_000_00n, accountId: 'nequi-pastor' }),
    ];

    expect(planTitheTransfer(funds, entries, meeting, null, accounts)).toMatchObject({ entry: { accountId: 'nequi-pastor' } });
  });

  it('takes Efectivo when it is even', () => {
    const entries = [entry({ amount: 50_000_00n, accountId: 'nequi-pastor' }), entry({ amount: 50_000_00n })];

    expect(planTitheTransfer(funds, entries, meeting, null, accounts)).toMatchObject({ entry: { accountId: 'efectivo' } });
  });
});

describe('reversals of tithes', () => {
  const reversal = (over: Partial<Entry>) => entry({ type: 'REVERSAL', reversedType: 'INCOME', reversesId: 'old', ...over });

  it('subtracts a reversed tithe from the tithes of the reconciliation that takes the reversal', () => {
    const entries = [entry({ amount: 300_000_00n }), reversal({ amount: 100_000_00n })];
    expect(titheTransferSummary(funds, entries, null)).toMatchObject({ tithes: 200_000_00n, proposal: 20_000_00n });
  });

  it('proposes nothing, never a negative amount, when more is reversed than given', () => {
    const entries = [reversal({ amount: 100_000_00n })];
    expect(titheTransferSummary(funds, entries, null)).toMatchObject({ tithes: -100_000_00n, proposal: 0n, amount: 0n });
    expect(planTitheTransfer(funds, entries, meeting, null, accounts)).toEqual({ ok: true, amount: 0n, proposal: 0n, entry: null });
  });

  it('does not count the reversal of something that is not a tithe', () => {
    const entries = [entry({ amount: 300_000_00n }), reversal({ ...OFFERING }), reversal({ reversedType: 'EXPENSE' })];
    expect(titheTransferSummary(funds, entries, null)).toMatchObject({ tithes: 300_000_00n, proposal: 30_000_00n });
  });
});

describe('titheTotals: what the treasurer sees while recording (spec 113, stories 34 to 37)', () => {
  const closed = { fortnight: '2026-11-30', opening: false };
  const taken = { reconciliationId: 'r1' };

  it('adds the pending tithes, envelopes (Efectivo) apart from transfers (the digital accounts), and nothing else', () => {
    const entries = [
      entry({ amount: 120_000_00n }),
      entry({ amount: 50_000_00n }),
      entry({ amount: 150_000_00n, accountId: 'nequi-tesorero' }),
      entry({ amount: 50_000_00n, accountId: 'nequi-pastor' }),
      // Neither an offering, nor what is already reconciled, nor a transfer between funds.
      entry({ ...OFFERING, amount: 9_000_00n }),
      entry({ amount: 7_000_00n, ...taken }),
      entry({ type: 'FUND_TRANSFER', toFundId: 'ddd', amount: 4_000_00n }),
    ];

    expect(titheTotals(funds, entries, closed, accounts).fortnight).toEqual({
      total: 370_000_00n,
      envelopes: 170_000_00n,
      transfers: 200_000_00n,
      reversals: 0n,
    });
  });

  it('is the same figure the 10 % is proposed on, with a pending reversal apart', () => {
    const entries = [
      entry({ amount: 100_000_00n }),
      entry({ type: 'REVERSAL', reversedType: 'INCOME', amount: 30_000_00n }),
    ];

    const { fortnight } = titheTotals(funds, entries, closed, accounts);

    expect(fortnight).toEqual({ total: 70_000_00n, envelopes: 100_000_00n, transfers: 0n, reversals: -30_000_00n });
    expect(fortnight.total).toBe(titheTransferSummary(funds, entries, null).tithes);
  });

  it('gives as previous balance that of the fund General, offerings included, in every account, with what was reconciled (issue 162)', () => {
    const entries = [
      entry({ amount: 300_000_00n, ...taken }),
      entry({ amount: 200_000_00n, accountId: 'nequi-tesorero', ...taken }),
      entry({ type: 'EXPENSE', amount: 80_000_00n, ...taken }),
      entry({ type: 'FUND_TRANSFER', toFundId: 'ddd', amount: 50_000_00n, ...taken }),
      entry({ type: 'ACCOUNT_TRANSFER', toAccountId: 'nequi-tesorero', amount: 10_000_00n, ...taken }),
      entry({ ...OFFERING, amount: 9_000_00n, ...taken }),
      // Another fund is not the General.
      entry({ fundId: 'protemplo', incomeClass: null, amount: 60_000_00n, ...taken }),
      // Pending: it does not move the balance the last meeting left.
      entry({ amount: 999_000_00n }),
      entry({ type: 'EXPENSE', amount: 1_000_00n }),
    ];

    expect(titheTotals(funds, entries, closed, accounts).previous).toEqual({ balance: 379_000_00n, closed });
  });

  it('with no closed reconciliation, the previous balance is the opening balance of the fund General', () => {
    const entries = [
      entry({ type: 'OPENING_BALANCE', amount: 500_000_00n }),
      entry({ type: 'OPENING_BALANCE', amount: 40_000_00n, accountId: 'nequi-tesorero' }),
      entry({ type: 'OPENING_BALANCE', amount: 8_000_00n, incomeClass: null }),
      entry({ type: 'OPENING_BALANCE', amount: 1_000_00n, fundId: 'protemplo', incomeClass: null }),
      entry({ amount: 100_000_00n }),
    ];

    expect(titheTotals(funds, entries, null, accounts).previous).toEqual({ balance: 548_000_00n, closed: null });
  });

  it('and zero without opening balances', () => {
    expect(titheTotals(funds, [entry({})], null, accounts).previous).toEqual({ balance: 0n, closed: null });
  });
});

describe('the anonymous tithe in the totals (spec 113, story 29)', () => {
  it('adds to the tithes of the fortnight and to the 10 % proposed on them', () => {
    const entries = [entry({ memberId: 'm-1' }), entry({ anonymous: true }), entry({ anonymous: true, accountId: 'nequi-tesorero' })];

    expect(titheTotals(funds, entries, null, accounts).fortnight).toMatchObject({ total: 300_000_00n, envelopes: 200_000_00n, transfers: 100_000_00n });
    expect(titheTransferSummary(funds, entries, null)).toMatchObject({ tithes: 300_000_00n, proposal: 30_000_00n });
  });
});
