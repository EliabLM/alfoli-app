import { describe, expect, it } from 'vitest';
import type { MoneyAccount } from './accounts';
import {
  availableFrom,
  availableMoney,
  distributionText,
  generalBalances,
  openDistribution,
  withTitheProposal,
  type DistributionBase,
  type DistributionLine,
} from './distribution';
import type { Fund } from './funds';
import type { Entry } from './ledger';
import type { LineItem } from './line-items';
import { titheProposal } from './tithe-of-tithes';

const general: Fund = { id: 'f-gn', name: 'General', kind: 'GENERAL', active: true, restricted: false };
const missions: Fund = { id: 'f-mi', name: 'Misiones', kind: 'REGULAR', active: true, restricted: false };
const funds = [general, missions];

const accounts: MoneyAccount[] = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true },
  { id: 'a-ne', name: 'Nequi del tesorero', kind: 'REGULAR', active: true },
  { id: 'a-old', name: 'Cuenta cerrada', kind: 'REGULAR', active: false },
];

let sequence = 0;
const entry = (extra: Partial<Entry>): Entry => ({
  id: `e-${++sequence}`,
  type: 'INCOME',
  date: '2026-12-13',
  concept: 'Ingreso',
  amount: 10_000_000n,
  fundId: general.id,
  incomeClass: 'OFFERING',
  accountId: 'a-ef',
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date(Date.UTC(2026, 11, 13, 15, 0, sequence)),
  reconciliationId: null,
  ...extra,
});

const entries: Entry[] = [
  entry({ type: 'OPENING_BALANCE', incomeClass: null, amount: 80_000_000n, reconciliationId: 'r-0' }),
  entry({ incomeClass: 'TITHE', amount: 38_000_000n, accountId: 'a-ne' }),
  entry({ type: 'EXPENSE', incomeClass: null, amount: 6_000_000n }),
  entry({ amount: 5_000_000n, fundId: missions.id }),
  entry({ type: 'FUND_TRANSFER', incomeClass: null, amount: 1_000_000n, fundId: general.id, toFundId: missions.id, reconciliationId: 'r-0' }),
];

const lineItem = (id: string, name: string, kind: LineItem['kind'] = 'REGULAR', type: LineItem['type'] = 'PAYMENT'): LineItem => ({
  id,
  name,
  kind,
  type,
  active: true,
  protected: kind !== 'REGULAR',
  ministryId: null,
  toFundId: null,
});
const titheItem = lineItem('r-dd', 'Diezmo de diezmos', 'TITHE_OF_TITHES', 'TRANSFER');
const rent = lineItem('r-rent', 'Arriendo');

const base: DistributionBase = {
  saved: false,
  fromPrevious: true,
  lineItems: [titheItem, rent].map((item) => ({ ...item, toFundName: null })),
  ministries: [],
  accounts,
};

const line = (id: string, lineItemId: string, parts: [string, bigint][]): DistributionLine => ({
  id,
  lineItemId,
  concept: '',
  ministryId: null,
  parts: parts.map(([accountId, amount]) => ({ accountId, amount })),
});

describe('what the general fund has to distribute, from balances (issue 444)', () => {
  it('is the balance of each account of the General fund before this distribution', () => {
    expect(Object.fromEntries(generalBalances(funds, entries))).toEqual({ 'a-ef': 73_000_000n, 'a-ne': 38_000_000n });
  });

  it('gives the same available money as summing the entries, with the accounts the lines use', () => {
    const lines = [line('l-1', 'r-rent', [['a-old', 0n]])];

    expect(availableFrom(generalBalances(funds, entries), accounts, lines)).toEqual(availableMoney(funds, entries, accounts, lines));
    expect(availableFrom(generalBalances(funds, entries), accounts, lines).map((money) => money.accountId)).toEqual(['a-ef', 'a-ne', 'a-old']);
  });

  it('adds what the entries not yet sent move, like the server would with them saved', () => {
    const unsent = [entry({ incomeClass: 'TITHE', amount: 12_000_000n }), entry({ type: 'EXPENSE', incomeClass: null, amount: 2_000_000n, accountId: 'a-ne' })];
    const saved = generalBalances(funds, entries);
    const together = new Map(saved);
    for (const [accountId, amount] of generalBalances(funds, unsent)) together.set(accountId, (together.get(accountId) ?? 0n) + amount);

    expect(Object.fromEntries(together)).toEqual(Object.fromEntries(generalBalances(funds, [...entries, ...unsent])));
  });
});

describe('the open distribution', () => {
  it('carries the tithes of the fortnight, the proposal for the tithe of tithes and what each account has', () => {
    const lines = [line('l-1', 'r-dd', [['a-ef', 3_800_000n]])];

    const view = openDistribution(base, lines, generalBalances(funds, entries), entries);

    expect(view).toMatchObject({ saved: false, fromPrevious: true, lines, tithes: titheProposal(entries).tithes, titheProposal: titheProposal(entries).proposal });
    expect(view.tithes).toBe(38_000_000n);
    expect(view.titheProposal).toBe(3_800_000n);
    expect(view.available).toEqual(availableMoney(funds, entries, accounts, lines));
    expect(view.lineItems).toEqual(base.lineItems);
  });
});

describe('the template with a new proposal', () => {
  const lines = [line('l-dd', 'r-dd', [['a-ne', 3_000_000n]]), line('l-rent', 'r-rent', [['a-ef', 0n]])];

  it('changes the amount of the tithe of tithes line only, in the account it already had', () => {
    expect(withTitheProposal(lines, base.lineItems, 5_000_000n)).toEqual([line('l-dd', 'r-dd', [['a-ne', 5_000_000n]]), lines[1]]);
  });

  it('leaves the lines as they are when there is no tithe of tithes line or it has no account', () => {
    expect(withTitheProposal([lines[1]], base.lineItems, 5_000_000n)).toEqual([lines[1]]);
    const empty = [line('l-dd', 'r-dd', [])];
    expect(withTitheProposal(empty, base.lineItems, 5_000_000n)).toEqual(empty);
  });
});

describe('the distribution in words', () => {
  it('counts the lines and adds what they distribute', () => {
    expect(distributionText([])).toBe('sin líneas');
    expect(distributionText([line('l-1', 'r-rent', [['a-ef', 10_000_000n]])])).toBe('1 línea, $100.000');
    expect(distributionText([line('l-1', 'r-rent', [['a-ef', 10_000_000n], ['a-ne', 5_000_000n]]), line('l-2', 'r-dd', [['a-ef', 1_000_000n]])])).toBe('2 líneas, $160.000');
  });
});
