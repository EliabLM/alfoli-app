import { describe, expect, it } from 'vitest';
import type { MoneyAccount } from './accounts';
import type { Fund } from './funds';
import { accountBalances, ledger, type Entry } from './ledger';
import type { LedgerFilters } from './ledger-filters';
import { rangeSummary } from './range-summary';

const funds: Fund[] = [
  { id: 'f-gn', name: 'General', kind: 'GENERAL', active: true, restricted: false },
  { id: 'f-pt', name: 'Protemplo', kind: 'REGULAR', active: true, restricted: false },
];
const accounts: MoneyAccount[] = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true },
  { id: 'a-nt', name: 'Nequi del tesorero', kind: 'REGULAR', active: true },
];

let recorded = 0;
const entry = (id: string, date: string, pesos: number, extra: Partial<Entry> = {}): Entry => ({
  id,
  type: 'INCOME',
  date,
  concept: id,
  amount: BigInt(pesos) * 100n,
  fundId: 'f-gn',
  accountId: 'a-ef',
  toAccountId: null,
  toFundId: null,
  memberId: null,
  incomeClass: 'OFFERING',
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date(Date.UTC(2027, 0, 1, 0, 0, recorded++)),
  reconciliationId: null,
  ...extra,
});

const expense = (ministryId = 'mi-adm'): Partial<Entry> => ({ type: 'EXPENSE', incomeClass: null, ministryId });
const reversal = (original: Entry, date: string): Entry =>
  entry(`undo ${original.id}`, date, Number(original.amount / 100n), {
    ...original,
    id: `undo ${original.id}`,
    date,
    recordedAt: new Date(Date.UTC(2027, 1, 1, 0, 0, recorded++)),
    type: 'REVERSAL',
    reversedType: original.type as 'EXPENSE',
    reversesId: original.id,
    reversalReason: 'Repetido',
  });

const oldExpense = entry('old expense', '2026-10-20', 700, { ...expense(), reconciliationId: 'r-1' });
const rent = entry('rent', '2026-11-10', 300, { ...expense(), reconciliationId: 'r-1' });
const oldIncome = entry('old income', '2026-10-25', 250, { reconciliationId: 'r-1' });
const entries = [
  entry('opening cash', '2026-10-01', 10_000, { type: 'OPENING_BALANCE', incomeClass: null }),
  entry('opening nequi', '2026-11-05', 5_000, { type: 'OPENING_BALANCE', incomeClass: null, accountId: 'a-nt' }),
  oldExpense,
  oldIncome,
  entry('tithe', '2026-11-01', 2_000, { incomeClass: 'TITHE', memberId: 'm-1' }),
  rent,
  entry('offering nequi', '2026-11-15', 800, { accountId: 'a-nt' }),
  entry('deposit', '2026-11-20', 1_500, { type: 'ACCOUNT_TRANSFER', incomeClass: null, toAccountId: 'a-nt' }),
  entry('to building', '2026-11-30', 400, { type: 'FUND_TRANSFER', incomeClass: null, toFundId: 'f-pt' }),
  reversal(oldExpense, '2026-11-25'),
  reversal(oldIncome, '2026-11-26'),
  reversal(rent, '2026-11-27'),
  entry('december offering', '2026-12-05', 90),
];

const book = ledger(funds, entries, { accounts, fundId: 'f-gn' });
const november = { from: '2026-11-01', to: '2026-11-30' };
const summary = (filters: LedgerFilters) => rangeSummary(book.rows, filters);
const pesos = (value: number) => BigInt(value) * 100n;
const lastBalanceUntil = (to: string) => book.rows.filter((row) => row.date <= to).at(-1)!.balance;

describe('rangeSummary with only dates', () => {
  it('adds up: before plus income less expense is the running balance of the last line of the range', () => {
    const result = summary(november)!;

    expect(result).toEqual({
      income: pesos(2_000 + 800 + 700 + 300),
      expense: pesos(300 + 400 + 250),
      balances: { before: pesos(10_000 + 5_000 - 700 + 250), after: pesos(17_400) },
    });
    expect(result.balances!.before + result.income - result.expense).toBe(result.balances!.after);
    expect(result.balances!.after).toBe(lastBalanceUntil('2026-11-30'));
  });

  it('adds up with a reversal whose original is out of the range', () => {
    const result = summary({ from: '2026-11-25', to: '2026-11-26' })!;

    expect(result).toEqual({
      income: pesos(700),
      expense: pesos(250),
      balances: { before: lastBalanceUntil('2026-11-24'), after: lastBalanceUntil('2026-11-26') },
    });
  });

  it('counts the transfers to a fund as expense and leaves out the ones between accounts', () => {
    expect(summary({ from: '2026-11-20', to: '2026-11-20' })).toMatchObject({ income: 0n, expense: 0n });
    expect(summary({ from: '2026-11-30', to: '2026-11-30' })).toMatchObject({ income: 0n, expense: pesos(400) });
  });

  it('leaves either side of the range open', () => {
    expect(summary({ from: '2026-12-01' })!.balances!.after).toBe(book.total);
    const until = summary({ to: '2026-10-31' })!;
    expect(until.balances).toEqual({ before: pesos(10_000), after: lastBalanceUntil('2026-10-31') });
    expect(until).toMatchObject({ income: pesos(250), expense: pesos(700) });
  });

  it('puts an opening balance dated inside the range before it, not in the income', () => {
    const result = summary({ from: '2026-11-05', to: '2026-11-05' })!;

    expect(result).toMatchObject({ income: 0n, expense: 0n });
    expect(result.balances!.after).toBe(lastBalanceUntil('2026-11-05'));
    expect(result.balances!.before).toBe(result.balances!.after);
  });

  it('keeps the balances of a range without movements', () => {
    expect(summary({ from: '2026-11-06', to: '2026-11-09' })).toEqual({
      income: 0n,
      expense: 0n,
      balances: { before: lastBalanceUntil('2026-11-05'), after: lastBalanceUntil('2026-11-05') },
    });
  });
});

describe('rangeSummary with dates and account', () => {
  it.each([
    ['a-ef', 1_500],
    ['a-nt', 0],
  ])('is the one of the account %s, with its transfers, and ends in its balance', (accountId, deposited) => {
    const result = summary({ ...november, accountId })!;
    const balance = accountBalances(entries.filter((item) => item.date <= '2026-11-30'), 'f-gn').get(accountId)!;

    expect(result.balances!.after).toBe(balance);
    expect(result.balances!.before + result.income - result.expense).toBe(balance);
    expect(result.expense).toBe(accountId === 'a-ef' ? pesos(300 + 400 + 250 + deposited) : 0n);
  });

  it('counts a transfer into the account as income', () => {
    expect(summary({ ...november, accountId: 'a-nt' })!.income).toBe(pesos(800 + 1_500));
  });
});

describe('rangeSummary with another filter: only income and expense of what passes it', () => {
  it.each<[string, LedgerFilters, number, number]>([
    ['kind', { kinds: ['TITHE', 'OFFERING'] }, 2_800, 0],
    ['kind of reversals', { kinds: ['REVERSAL'] }, 1_000, 250],
    ['ministry, with the reversal of its expense', { ministryId: 'mi-adm' }, 1_000, 300],
    ['member', { memberId: 'm-1' }, 2_000, 0],
    ['state', { status: 'RECONCILED' }, 1_000, 550],
    ['kind and account', { kinds: ['ACCOUNT_TRANSFER'], accountId: 'a-nt' }, 1_500, 0],
  ])('by %s, without balances', (_name, filters, income, expenseTotal) => {
    expect(summary({ ...november, ...filters })).toEqual({ income: pesos(income), expense: pesos(expenseTotal), balances: null });
  });

  it('is not there when nothing of the range passes the filter', () => {
    expect(summary({ ...november, ministryId: 'mi-otro' })).toBeNull();
  });
});

describe('rangeSummary without a date filter', () => {
  it.each<[string, LedgerFilters]>([
    ['no filters', {}],
    ['only other filters', { accountId: 'a-ef', kinds: ['EXPENSE'] }],
    ['the dates swapped', { from: '2026-11-30', to: '2026-11-01' }],
  ])('is not there with %s', (_name, filters) => {
    expect(summary(filters)).toBeNull();
  });
});
