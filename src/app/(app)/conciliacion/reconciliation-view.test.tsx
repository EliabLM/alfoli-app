import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MoneyAccount } from '@/domain/accounts';
import { countedCashCheck, countSheet } from '@/domain/count';
import { fortnightSummary } from '@/domain/fortnight-summary';
import type { Fund } from '@/domain/funds';
import type { Entry } from '@/domain/ledger';
import { ledgerSummary } from '@/domain/ledger-summary';
import { titheTotals } from '@/domain/tithe-of-tithes';
import type { Meeting } from './load-meeting';
import { ReconciliationView } from './reconciliation-view';

vi.mock('./actions', () => ({
  openReconciliationAction: vi.fn(),
  openOpeningBalancesAction: vi.fn(),
  closeReconciliationAction: vi.fn(),
  recordEnvelopeAction: vi.fn(),
  recordCountTransferAction: vi.fn(),
  saveLooseCashAction: vi.fn(),
  deleteLooseCashAction: vi.fn(),
  noteCountedCashAction: vi.fn(),
  noteRealMoneyAction: vi.fn(),
  saveOpeningBalancesAction: vi.fn(),
  saveDistributionAction: vi.fn(),
}));
vi.mock('../libro/actions', () => ({
  recordExpenseAction: vi.fn(),
  recordIncomeAction: vi.fn(),
  recordAccountTransferAction: vi.fn(),
}));
vi.mock('../miembros/actions', () => ({}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const funds: Fund[] = [{ id: 'f-gn', name: 'General', kind: 'GENERAL', active: true, restricted: false }];
const accounts: MoneyAccount[] = [{ id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true }];

const offering = (id: string, amount: bigint): Entry => ({
  id,
  type: 'INCOME',
  date: '2026-12-15',
  concept: 'Ofrenda',
  amount,
  fundId: 'f-gn',
  incomeClass: 'OFFERING',
  accountId: 'a-ef',
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date('2026-12-15T15:00:00Z'),
  reconciliationId: null,
});

const meeting = (entries: Entry[]): Meeting => ({
  open: {
    id: 'r-1',
    status: 'OPEN',
    title: 'Quincena del 15-dic-2026',
    opening: false,
    fortnight: '2026-12-15',
    meetingDate: '2026-12-16',
    openedAt: new Date('2026-12-16T12:00:00Z'),
    closedAt: null,
    pending: entries,
    count: countSheet(funds, [], entries, 'r-1', accounts),
    ledgerSummary: ledgerSummary(funds, [], entries, accounts),
    accounts: accounts.map((account) => ({ ...account, balance: 0n })),
    differences: [],
    countedCash: countedCashCheck(funds, entries, 'r-1', null, accounts),
    summary: fortnightSummary(funds, entries, null),
    openingSheet: null,
    distribution: null,
  },
  canLoadOpening: false,
  people: [],
  skipped: [],
  incomeDate: '2026-12-15',
  titheTotals: titheTotals(funds, entries, null, accounts),
});

async function show(canWrite = true) {
  const book = { entries: [offering('e-1', 6_000_000n)], asked: 0 };
  const load = async () => {
    book.asked += 1;
    return meeting(book.entries);
  };
  await act(async () => {
    render(
      <ReconciliationView initial={meeting(book.entries)} canWrite={canWrite} funds={[]} ministries={[]} lineItems={[]} members={[]} today="2026-12-16" load={load} />,
    );
  });
  return book;
}

const block = () => within(screen.getByRole('region', { name: 'Lo que trae el libro' }));
const row = () => block().getByRole('button', { name: /^Ofrendas en efectivo/ });

describe('«Lo que trae el libro» in the open reconciliation (issue 334)', () => {
  it('goes above the count, for the treasurer and for the pastor', async () => {
    for (const canWrite of [true, false]) {
      await show(canWrite);

      expect(row().textContent).toBe('Ofrendas en efectivo1 movimiento$60.000');
      const summary = screen.getByRole('region', { name: 'Lo que trae el libro' });
      const count = screen.getByRole('region', { name: 'Sobres' });
      expect(summary.compareDocumentPosition(count) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      cleanup();
    }
  });
});
