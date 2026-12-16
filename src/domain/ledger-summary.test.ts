import { describe, expect, it } from 'vitest';
import type { MoneyAccount } from './accounts';
import type { Fund } from './funds';
import { accountBalances, type Entry } from './ledger';
import { ledgerSummary, type LedgerSummary, type SummaryGroup } from './ledger-summary';
import type { Member } from './members';
import { planClose } from './reconciliation';

const fund = (id: string, name: string, kind: Fund['kind']): Fund => ({ id, name, kind, active: true, restricted: false });
const general = fund('f-gn', 'General', 'GENERAL');
const temple = fund('f-te', 'Protemplo', 'REGULAR');
const titheOfTithes = fund('f-dd', 'Diezmo de diezmos', 'TITHE_OF_TITHES');
const funds = [general, temple, titheOfTithes];

const account = (id: string, name: string, extra: Partial<MoneyAccount> = {}): MoneyAccount => ({ id, name, kind: 'REGULAR', active: true, ...extra });
const cash = account('a-ef', 'Efectivo', { kind: 'CASH' });
const treasurerNequi = account('a-nt', 'Nequi del tesorero');
const oldNequi = account('a-nv', 'Nequi viejo', { active: false });
const accounts = [cash, treasurerNequi, oldNequi];

const members: Member[] = [{ id: 'm-1', name: 'Marta Inventada', type: 'PERSON', active: true }];

let sequence = 0;
const entry = (extra: Partial<Entry> = {}): Entry => ({
  id: `e-${++sequence}`,
  type: 'INCOME',
  date: '2026-12-15',
  concept: 'Movimiento de prueba',
  amount: 100n,
  fundId: general.id,
  incomeClass: null,
  accountId: cash.id,
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date(Date.UTC(2026, 11, 15, 15, 0, sequence)),
  reconciliationId: null,
  ...extra,
});

const pesos = (amount: number) => BigInt(amount) * 100n;
const tithe = (amount: number, extra: Partial<Entry> = {}) => entry({ incomeClass: 'TITHE', concept: 'Diezmo', amount: pesos(amount), ...extra });
const offering = (amount: number, extra: Partial<Entry> = {}) => entry({ incomeClass: 'OFFERING', concept: 'Ofrenda', amount: pesos(amount), ...extra });
const expense = (amount: number, extra: Partial<Entry> = {}) => entry({ type: 'EXPENSE', concept: 'Aseo', amount: pesos(amount), ...extra });
const betweenAccounts = (amount: number, extra: Partial<Entry> = {}) =>
  entry({ type: 'ACCOUNT_TRANSFER', concept: 'Traslado entre cuentas', amount: pesos(amount), toAccountId: treasurerNequi.id, ...extra });
const reversalOf = (original: Entry, extra: Partial<Entry> = {}) =>
  entry({
    ...original,
    id: `e-${++sequence}`,
    type: 'REVERSAL',
    concept: `Anulación: ${original.concept}`,
    reversesId: original.id,
    reversedType: original.type as Entry['reversedType'],
    reconciliationId: null,
    ...extra,
  });

const summaryOf = (entries: Entry[]) => ledgerSummary(funds, members, entries, accounts);
const rowsOf = (summary: LedgerSummary): SummaryGroup[] => [
  summary.cashTithes,
  summary.digitalTithes,
  summary.cashOfferings,
  summary.digitalOfferings,
  summary.expenses,
  summary.others,
];
const ids = (group: SummaryGroup) => group.lines.map((line) => line.id);

describe('ledgerSummary: what the book brings to the reconciliation (spec 330, stories 16 to 22)', () => {
  it('splits the tithes by how they arrived, every digital account in the same row, and adds both up', () => {
    const inCash = [tithe(300_000, { memberId: 'm-1' }), tithe(50_000)];
    const digital = [tithe(120_000, { accountId: treasurerNequi.id }), tithe(80_000, { accountId: oldNequi.id })];

    const summary = summaryOf([...inCash, ...digital]);

    expect(summary.cashTithes).toMatchObject({ count: 2, total: pesos(350_000) });
    expect(summary.digitalTithes).toMatchObject({ count: 2, total: pesos(200_000) });
    expect(ids(summary.digitalTithes)).toEqual(digital.map(({ id }) => id));
    expect(summary.tithes).toEqual({ count: 4, total: pesos(550_000) });
    expect(summary.offerings).toEqual({ count: 0, total: 0n });
  });

  it('counts the anonymous tithes as tithes', () => {
    const summary = summaryOf([tithe(30_000, { anonymous: true }), tithe(20_000, { anonymous: true, accountId: treasurerNequi.id })]);

    expect(summary.cashTithes).toMatchObject({ count: 1, total: pesos(30_000) });
    expect(summary.digitalTithes).toMatchObject({ count: 1, total: pesos(20_000) });
    expect(summary.cashTithes.lines[0].anonymous).toBe(true);
  });

  it('brings the cash offerings, also those recorded in the book and not in the count', () => {
    const fromTheBook = offering(60_000);
    const fromTheCount = offering(15_000, { looseCashOfId: 'r-1' });
    const digital = offering(45_000, { accountId: treasurerNequi.id });

    const summary = summaryOf([fromTheBook, fromTheCount, digital]);

    expect(ids(summary.cashOfferings)).toEqual([fromTheBook.id, fromTheCount.id]);
    expect(summary.cashOfferings.total).toBe(pesos(75_000));
    expect(summary.digitalOfferings).toMatchObject({ count: 1, total: pesos(45_000) });
    expect(summary.offerings).toEqual({ count: 3, total: pesos(120_000) });
  });

  it('takes the expenses away, from any account', () => {
    const summary = summaryOf([expense(40_000), expense(10_000, { accountId: treasurerNequi.id })]);

    expect(summary.expenses).toMatchObject({ count: 2, total: -pesos(50_000) });
  });

  it('each line says the date, the member or the concept, the account and the amount', () => {
    const summary = summaryOf([tithe(300_000, { memberId: 'm-1' }), betweenAccounts(25_000)]);

    expect(summary.cashTithes.lines[0]).toMatchObject({
      date: '2026-12-15',
      concept: 'Diezmo',
      memberName: 'Marta Inventada',
      accountName: 'Efectivo',
      amount: pesos(300_000),
    });
    expect(summary.others.lines[0]).toMatchObject({ accountName: 'Efectivo', transfer: { toAccountName: 'Nequi del tesorero' }, amount: pesos(25_000) });
  });

  it('leaves out what another reconciliation already took', () => {
    const summary = summaryOf([tithe(90_000, { reconciliationId: 'r-0' }), tithe(10_000)]);

    expect(summary.cashTithes).toMatchObject({ count: 1, total: pesos(10_000) });
  });
});

describe('ledgerSummary: «Otros»', () => {
  it('is empty without transfers or reversals', () => {
    expect(summaryOf([tithe(1_000), offering(1_000), expense(1_000)]).others).toEqual({ count: 0, total: 0n, lines: [] });
  });

  it('a transfer between accounts is counted but adds nothing', () => {
    expect(summaryOf([betweenAccounts(200_000)]).others).toMatchObject({ count: 1, total: 0n });
  });

  it('a reversal goes against its original and does not touch the row of the original', () => {
    const taken = { reconciliationId: 'r-0' };
    const summary = summaryOf([
      tithe(100_000),
      reversalOf(tithe(30_000, taken)),
      reversalOf(expense(12_000, taken)),
      reversalOf(betweenAccounts(70_000, taken)),
    ]);

    expect(summary.tithes).toEqual({ count: 1, total: pesos(100_000) });
    expect(summary.expenses).toMatchObject({ count: 0, total: 0n });
    expect(summary.others).toMatchObject({ count: 3, total: pesos(-30_000 + 12_000) });
  });

  it('takes the pending entries of before that fit in no other row, so none is lost', () => {
    const old = [
      entry({ fundId: temple.id, amount: pesos(70_000) }),
      entry({ type: 'FUND_TRANSFER', toFundId: titheOfTithes.id, amount: pesos(10_000) }),
      entry({ type: 'OPENING_BALANCE', amount: pesos(5_000) }),
    ];

    const summary = summaryOf(old);

    expect(ids(summary.others)).toEqual(old.map(({ id }) => id));
    expect(summary.others.total).toBe(pesos(75_000));
  });
});

describe('ledgerSummary against what the closing takes', () => {
  const taken = { reconciliationId: 'r-0' };
  const entries = [
    tithe(300_000, { memberId: 'm-1' }),
    tithe(30_000, { anonymous: true }),
    tithe(120_000, { accountId: treasurerNequi.id }),
    tithe(80_000, { accountId: oldNequi.id }),
    offering(60_000),
    offering(45_000, { accountId: treasurerNequi.id }),
    expense(40_000),
    expense(15_000, { accountId: treasurerNequi.id, fundId: temple.id }),
    betweenAccounts(200_000),
    reversalOf(tithe(25_000, taken)),
    reversalOf(expense(12_000, taken)),
    reversalOf(betweenAccounts(70_000, taken)),
    reversalOf(entry({ type: 'FUND_TRANSFER', toFundId: temple.id, amount: pesos(9_000), ...taken })),
    entry({ type: 'FUND_TRANSFER', toFundId: titheOfTithes.id, amount: pesos(10_000) }),
    entry({ fundId: temple.id, amount: pesos(70_000) }),
    entry({ type: 'OPENING_BALANCE', amount: pesos(5_000) }),
    tithe(999_000, taken),
  ];

  it('each pending entry is in one row and only one', () => {
    const plan = planClose(
      { status: 'OPEN', opening: false, fortnight: '2026-12-15' },
      entries,
      [{ userId: 'u-1', name: 'Rosa Prueba', role: 'TREASURER' }],
      ['u-1'],
    );
    if (!plan.ok) throw new Error(plan.errors.join(' '));

    const shown = rowsOf(summaryOf(entries)).flatMap(ids);

    expect(shown.toSorted()).toEqual(plan.entryIds.toSorted());
    expect(rowsOf(summaryOf(entries)).reduce((count, row) => count + row.count, 0)).toBe(plan.entryIds.length);
  });

  it('the rows add up to what those entries move in the accounts', () => {
    const moved = [...accountBalances(entries.filter((one) => !one.reconciliationId)).values()].reduce((sum, amount) => sum + amount, 0n);

    const shown = rowsOf(summaryOf(entries)).reduce((sum, row) => sum + row.total, 0n);

    expect(moved).toBe(pesos(642_000));
    expect(shown).toBe(moved);
  });
});
