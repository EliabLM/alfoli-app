import { describe, expect, it } from 'vitest';
import type { Fund } from './funds';
import type { Entry } from './ledger';
import { isEarlierDated, minutesTotals } from './minutes';

const fund = (id: string, name: string, extra: Partial<Fund> = {}): Fund => ({
  id,
  name,
  kind: 'REGULAR',
  active: true,
  restricted: false,
  ...extra,
});
const funds = [
  fund('tithes', 'Diezmos', { kind: 'TITHES' }),
  fund('offerings', 'Ofrendas', { kind: 'OFFERINGS' }),
  fund('building', 'Protemplo'),
  fund('unused', 'Sin uso'),
];

let sequence = 0;
const entry = (extra: Partial<Entry> = {}): Entry => ({
  id: `e-${++sequence}`,
  type: 'INCOME',
  date: '2026-11-28',
  concept: 'Movimiento de prueba',
  amount: 10_000_000n,
  fundId: 'offerings',
  accountId: 'a-ef',
  toAccountId: null,
  channel: 'CASH',
  toFundId: null,
  toChannel: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date('2026-11-28T15:00:00Z'),
  reconciliationId: 'now',
  ...extra,
});

describe('isEarlierDated: what came in late (story 56)', () => {
  it('marks a date of a fortnight before the one of the reconciliation', () => {
    // Quincena del 30 de noviembre: from the 15th back is an earlier one.
    expect(isEarlierDated('2026-11-15', '2026-11-30')).toBe(true);
    expect(isEarlierDated('2026-10-02', '2026-11-30')).toBe(true);
    expect(isEarlierDated('2026-11-16', '2026-11-30')).toBe(false);
    // What came after the fortnight and before the meeting is not late.
    expect(isEarlierDated('2026-12-04', '2026-11-30')).toBe(false);
  });

  it('for the quincena of a 15th, marks from the end of the month before back', () => {
    expect(isEarlierDated('2026-10-31', '2026-11-15')).toBe(true);
    expect(isEarlierDated('2026-11-01', '2026-11-15')).toBe(false);
    expect(isEarlierDated('2026-12-31', '2027-01-15')).toBe(true);
  });
});

const accounts = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH' as const, active: true },
  { id: 'a-nt', name: 'Nequi del tesorero', kind: 'REGULAR' as const, active: true },
  { id: 'a-np', name: 'Nequi del pastor', kind: 'REGULAR' as const, active: true },
  { id: 'a-later', name: 'Cuenta creada después', kind: 'REGULAR' as const, active: true },
];
const inNequi = { accountId: 'a-nt', channel: 'TRANSFER' as const };

describe('minutesTotals: the totals by fund and by account of the minutes (story 55, spec 155)', () => {
  const before = entry({ amount: 50_000_000n, reconciliationId: 'before' });
  const tithe = entry({ fundId: 'tithes', amount: 100_000_000n, ...inNequi });
  const offering = entry({ amount: 20_000_000n });
  const expense = entry({ type: 'EXPENSE', amount: 5_000_000n });
  const toBuilding = entry({ type: 'FUND_TRANSFER', amount: 10_000_000n, toFundId: 'building' });
  const deposit = entry({ type: 'CHANNEL_TRANSFER', amount: 30_000_000n, toAccountId: 'a-nt', toChannel: 'TRANSFER' });
  const toPastor = entry({ type: 'CHANNEL_TRANSFER', amount: 40_000_000n, ...inNequi, toAccountId: 'a-np', toChannel: 'TRANSFER' });
  const taken = [tithe, offering, expense, toBuilding, deposit, toPastor];
  const totals = minutesTotals(funds, taken, [before, ...taken], accounts);

  it('adds up, by fund, what the reconciliation took and the balance it left', () => {
    expect(totals.byFund).toEqual([
      { id: 'tithes', name: 'Diezmos', income: 100_000_000n, expense: 0n, transfers: 0n, balance: 100_000_000n },
      {
        id: 'offerings',
        name: 'Ofrendas',
        income: 20_000_000n,
        expense: 5_000_000n,
        transfers: -10_000_000n,
        // The 50 of the meeting before are still there.
        balance: 55_000_000n,
      },
      { id: 'building', name: 'Protemplo', income: 0n, expense: 0n, transfers: 10_000_000n, balance: 10_000_000n },
    ]);
  });

  it('adds up by account, where a transfer moves money from one to another', () => {
    expect(totals.byAccount).toEqual([
      { id: 'a-ef', name: 'Efectivo', income: 20_000_000n, expense: 5_000_000n, transfers: -30_000_000n, balance: 35_000_000n },
      { id: 'a-nt', name: 'Nequi del tesorero', income: 100_000_000n, expense: 0n, transfers: -10_000_000n, balance: 90_000_000n },
      { id: 'a-np', name: 'Nequi del pastor', income: 0n, expense: 0n, transfers: 40_000_000n, balance: 40_000_000n },
    ]);
  });

  it('keeps Efectivo and the first digital account even with nothing in them', () => {
    expect(minutesTotals(funds, [], [], accounts).byAccount.map((line) => [line.name, line.balance])).toEqual([
      ['Efectivo', 0n],
      ['Nequi del tesorero', 0n],
    ]);
  });

  it('adds up the whole: a transfer is neither income nor expense', () => {
    expect(totals.total).toEqual({ income: 120_000_000n, expense: 5_000_000n, balance: 165_000_000n });
  });

  it('a reversal takes back from the column of its original', () => {
    const undone = [
      entry({ type: 'REVERSAL', reversedType: 'INCOME', amount: 20_000_000n }),
      entry({ type: 'REVERSAL', reversedType: 'EXPENSE', amount: 5_000_000n }),
      entry({ type: 'REVERSAL', reversedType: 'FUND_TRANSFER', amount: 10_000_000n, toFundId: 'building' }),
    ];
    const { byFund, total } = minutesTotals(funds, undone, [...taken, ...undone], accounts);

    expect(byFund.find((line) => line.id === 'offerings')).toMatchObject({
      income: -20_000_000n,
      expense: -5_000_000n,
      transfers: 10_000_000n,
    });
    expect(byFund.find((line) => line.id === 'building')).toMatchObject({ transfers: -10_000_000n, balance: 0n });
    expect(total).toMatchObject({ income: -20_000_000n, expense: -5_000_000n });
  });
});
