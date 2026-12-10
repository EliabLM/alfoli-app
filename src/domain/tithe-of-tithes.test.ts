import { describe, expect, it } from 'vitest';
import type { MoneyAccount } from './accounts';
import type { Fund } from './funds';
import type { Entry } from './ledger';
import { planTitheAdjustment, planTitheTransfer, titheOfTithes, titheTotals, titheTransferSummary } from './tithe-of-tithes';

const fund = (id: string, kind: Fund['kind']): Fund => ({ id, name: id, kind, active: true, restricted: false });
const funds = [fund('diezmos', 'TITHES'), fund('ofrendas', 'OFFERINGS'), fund('ddd', 'TITHE_OF_TITHES')];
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
  fundId: 'diezmos',
  accountId: 'efectivo',
  toAccountId: null,
  channel: 'CASH',
  toFundId: null,
  toChannel: null,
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
  it('is 10 % truncated to the peso: 123.456 give 12.345', () => {
    expect(titheOfTithes(123_456_00n)).toBe(12_345_00n);
  });

  it('truncates, never rounds up', () => {
    expect(titheOfTithes(99_999_00n)).toBe(9_999_00n);
  });

  it('is zero with no tithes and with less than 10 pesos of tithes', () => {
    expect(titheOfTithes(0n)).toBe(0n);
    expect(titheOfTithes(9_99n)).toBe(0n);
    expect(titheOfTithes(10_00n)).toBe(1_00n);
  });

  it('drops the centavos of the total', () => {
    expect(titheOfTithes(12_345_99n)).toBe(1_234_00n);
  });

  it('does not lose precision with the largest amounts of the book', () => {
    expect(titheOfTithes(999_999_999_999_99n)).toBe(99_999_999_999_00n);
  });
});

describe('titheTransferSummary', () => {
  it('adds up the tithes of both channels and takes 10 % of the total, not of each one', () => {
    const entries = [entry({ amount: 15_00n }), entry({ amount: 15_00n, channel: 'TRANSFER' })];

    expect(titheTransferSummary(funds, entries, null)).toEqual({
      tithes: 30_00n,
      proposal: 3_00n,
      amount: 3_00n,
      adjusted: false,
    });
  });

  it('leaves out offerings, expenses of the tithes and what an earlier reconciliation took', () => {
    const entries = [
      entry({ amount: 200_000_00n }),
      entry({ amount: 50_000_00n, fundId: 'ofrendas' }),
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
    expect(adjust('10.000')).toEqual({ ok: true, stored: 10_000_00n, before: 12_345_00n, after: 10_000_00n, proposal: 12_345_00n });
    expect(adjust('0')).toMatchObject({ ok: true, stored: 0n, after: 0n });
    expect(adjust('20.000')).toMatchObject({ ok: true, stored: 20_000_00n });
  });

  it('follows the proposal again when it is the amount typed', () => {
    expect(adjust('12.345', 0n)).toEqual({ ok: true, stored: null, before: 0n, after: 12_345_00n, proposal: 12_345_00n });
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
      amount: 12_345_00n,
      proposal: 12_345_00n,
      entry: {
        type: 'FUND_TRANSFER',
        date: '2026-12-06',
        concept: 'Traslado al Diezmo de diezmos',
        amount: 12_345_00n,
        fundId: 'diezmos',
        toFundId: 'ddd',
        accountId: 'efectivo',
        channel: 'CASH',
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

  it('takes the account where most of the tithes came, among all of them', () => {
    const entries = [
      entry({ amount: 40_000_00n }),
      entry({ amount: 30_000_00n, accountId: 'nequi-tesorero', channel: 'TRANSFER' }),
      entry({ amount: 50_000_00n, accountId: 'nequi-pastor', channel: 'TRANSFER' }),
    ];

    expect(planTitheTransfer(funds, entries, meeting, null, accounts)).toMatchObject({ entry: { accountId: 'nequi-pastor', channel: 'TRANSFER' } });
  });

  it('takes Efectivo when it is even', () => {
    const entries = [entry({ amount: 50_000_00n, accountId: 'nequi-pastor', channel: 'TRANSFER' }), entry({ amount: 50_000_00n })];

    expect(planTitheTransfer(funds, entries, meeting, null, accounts)).toMatchObject({ entry: { accountId: 'efectivo', channel: 'CASH' } });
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
    const entries = [entry({ amount: 300_000_00n }), reversal({ fundId: 'ofrendas' }), reversal({ reversedType: 'EXPENSE' })];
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
      entry({ fundId: 'ofrendas', amount: 9_000_00n }),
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

  it('gives as previous balance that of the tithes fund, both channels, with what was reconciled', () => {
    const entries = [
      entry({ amount: 300_000_00n, ...taken }),
      entry({ amount: 200_000_00n, channel: 'TRANSFER', ...taken }),
      entry({ type: 'EXPENSE', amount: 80_000_00n, ...taken }),
      entry({ type: 'FUND_TRANSFER', toFundId: 'ddd', amount: 50_000_00n, ...taken }),
      entry({ type: 'CHANNEL_TRANSFER', toChannel: 'TRANSFER', amount: 10_000_00n, ...taken }),
      entry({ fundId: 'ofrendas', amount: 9_000_00n, ...taken }),
      // Pending: it does not move the balance the last meeting left.
      entry({ amount: 999_000_00n }),
      entry({ type: 'EXPENSE', amount: 1_000_00n }),
    ];

    expect(titheTotals(funds, entries, closed, accounts).previous).toEqual({ balance: 370_000_00n, closed });
  });

  it('with no closed reconciliation, the previous balance is the opening balance of the fund', () => {
    const entries = [
      entry({ type: 'OPENING_BALANCE', amount: 500_000_00n }),
      entry({ type: 'OPENING_BALANCE', amount: 40_000_00n, channel: 'TRANSFER' }),
      entry({ type: 'OPENING_BALANCE', amount: 8_000_00n, fundId: 'ofrendas' }),
      entry({ amount: 100_000_00n }),
    ];

    expect(titheTotals(funds, entries, null, accounts).previous).toEqual({ balance: 540_000_00n, closed: null });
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
