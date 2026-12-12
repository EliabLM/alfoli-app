import { describe, expect, it } from 'vitest';
import type { MoneyAccount } from './accounts';
import type { Fund } from './funds';
import { ledger, type Entry } from './ledger';
import { entryPosition } from './ledger-page';

const fund = (id: string, name: string, extra: Partial<Fund> = {}): Fund => ({ id, name, kind: 'REGULAR', active: true, restricted: false, ...extra });
const funds = [fund('f-gn', 'General', { kind: 'GENERAL' }), fund('f-pt', 'Protemplo')];
const accounts: MoneyAccount[] = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true },
  { id: 'a-nt', name: 'Nequi del tesorero', kind: 'REGULAR', active: true },
];

const entry = (id: string, extra: Partial<Entry> = {}): Entry => ({
  id,
  type: 'INCOME',
  date: '2026-12-06',
  concept: id,
  amount: 1_000_00n,
  fundId: 'f-gn',
  accountId: 'a-ef',
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date('2026-12-06T12:00:00Z'),
  reconciliationId: null,
  ...extra,
});

describe('entryPosition', () => {
  it('follows the order of the book: the date, then when it was recorded, then the id', () => {
    const entries = [
      entry('e-5', { date: '2027-01-02', recordedAt: new Date('2026-12-01T00:00:00Z') }),
      entry('e-1', { date: '2026-11-30', recordedAt: new Date('2026-12-31T00:00:00Z') }),
      entry('e-3', { recordedAt: new Date('2026-12-06T09:00:00.010Z') }),
      entry('e-2', { recordedAt: new Date('2026-12-06T09:00:00.009Z') }),
      entry('e-4', { recordedAt: new Date('2026-12-06T09:00:00.010Z') }),
    ];
    const byPosition = [...entries].sort((a, b) => (entryPosition(a) < entryPosition(b) ? -1 : 1));

    expect(byPosition.map(({ id }) => id)).toEqual(['e-1', 'e-2', 'e-3', 'e-4', 'e-5']);
    expect(ledger(funds, entries, { accounts }).rows.map(({ id }) => id)).toEqual(byPosition.map(({ id }) => id));
  });
});
