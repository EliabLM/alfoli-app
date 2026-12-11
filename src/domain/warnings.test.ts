import { describe, expect, it } from 'vitest';
import type { CatalogItem, MinistryKind } from './catalog';
import type { Fund } from './funds';
import type { MoneyAccount } from './accounts';
import { ledger, planAccountTransfer, planExpense, planIncome, type Entry, type PlannedEntry } from './ledger';
import { accountWarnings, expenseWarnings, outflowWarning, overdrawnAccounts, restrictedOverdrawn } from './warnings';

const fund = (id: string, name: string, extra: Partial<Fund> = {}): Fund => ({
  id,
  name,
  kind: 'REGULAR',
  active: true,
  restricted: false,
  ...extra,
});

const titheOfTithes = fund('f-dd', 'Diezmo de diezmos', { kind: 'TITHE_OF_TITHES' });
const general = fund('f-gn', 'General', { kind: 'GENERAL' });
const building = fund('f-pt', 'Protemplo', { restricted: true });
const children = fund('f-gi', 'Gabinete infantil');
const funds = [titheOfTithes, general, building, children];

const item = (id: string, name: string, kind: MinistryKind = 'REGULAR'): CatalogItem => ({
  id,
  name,
  kind,
  active: true,
  protected: kind !== 'REGULAR',
});
const praise = item('m-al', 'Alabanzas', 'PRAISE');
const infantil = item('m-in', 'Infantil');
const ministries = [praise, infantil];

const account = (id: string, name: string, extra: Partial<MoneyAccount> = {}): MoneyAccount => ({ id, name, kind: 'REGULAR', active: true, ...extra });
const accounts = [
  account('a-ef', 'Efectivo', { kind: 'CASH' }),
  account('a-nt', 'Nequi del tesorero'),
  account('a-np', 'Nequi del pastor'),
  account('a-old', 'Cuenta vieja', { active: false }),
];

const expense = (fundId: string, ministryId: string, amount: string, accountId = 'a-ef'): PlannedEntry => {
  const planned = planExpense(
    { funds, accounts, ministries, lineItems: [] },
    { date: '2026-12-08', concept: 'Gasto de prueba', amount, fundId, accountId, ministryId, lineItemId: '', relatedParty: false },
  );
  if (!planned.ok) throw new Error(planned.errors.join(' '));
  return planned.entry;
};

let sequence = 0;
/** A saved entry from a planned one: a test only needs it in the book. */
const saved = (entry: PlannedEntry): Entry => ({ ...entry, id: `e-${++sequence}`, recordedAt: new Date(2026, 11, 6, 12, 0, sequence) });

/** An offering in the fund General; an income without a class in any other fund. */
const income = (fundId: string, amount: string, accountId = 'a-ef'): Entry => {
  const incomeClass = fundId === general.id ? 'OFFERING' : '';
  const planned = planIncome({ funds, accounts }, { date: '2026-12-06', concept: 'Ingreso de prueba', amount, fundId, incomeClass, accountId });
  if (!planned.ok) throw new Error(planned.errors.join(' '));
  return saved(planned.entry);
};

const warn = (entries: Entry[], entry: PlannedEntry) => expenseWarnings({ funds, entries }, entry);

describe('warning: an expense leaves a restricted fund below zero (story 33)', () => {
  it('warns when the fund does not hold the amount, naming the fund and how far below zero it ends', () => {
    const warnings = warn([income('f-pt', '100.000')], expense('f-pt', 'm-in', '130.000'));

    expect(warnings).toEqual([
      { code: 'RESTRICTED_FUND_NEGATIVE', message: 'El fondo restringido «Protemplo» queda en negativo: \u2212$30.000.' },
    ]);
  });

  it('warns when the fund was already below zero and the expense takes it further', () => {
    const entries = [saved(expense('f-pt', 'm-in', '10.000'))];

    expect(warn(entries, expense('f-pt', 'm-in', '5.000')).map((w) => w.code)).toEqual(['RESTRICTED_FUND_NEGATIVE']);
  });

  it('does not warn when the fund ends at exactly zero or above', () => {
    expect(warn([income('f-pt', '100.000')], expense('f-pt', 'm-in', '100.000'))).toEqual([]);
    expect(warn([income('f-pt', '100.000')], expense('f-pt', 'm-in', '20.000'))).toEqual([]);
  });

  it('does not warn for a fund that is not restricted: it only goes below zero', () => {
    expect(warn([], expense('f-gi', 'm-in', '50.000'))).toEqual([]);
  });

  it('counts the whole book of the fund, transfers included, not only what the same account holds', () => {
    const entries = [income('f-pt', '100.000'), income('f-gn', '100.000')];

    expect(warn(entries, expense('f-pt', 'm-in', '100.000'))).toEqual([]);
  });
});

describe('the ministry of an expense gives no warning: it only says who spent (issue 171)', () => {
  it('does not warn when the ministry of praise is paid from another fund', () => {
    expect(warn([income('f-gn', '200.000')], expense('f-gn', 'm-al', '50.000'))).toEqual([]);
  });

  it('does not warn when the Diezmo de diezmos pays any ministry', () => {
    const entries = [income('f-dd', '200.000')];

    expect(warn(entries, expense('f-dd', 'm-in', '50.000'))).toEqual([]);
    expect(warn(entries, expense('f-dd', 'm-al', '50.000'))).toEqual([]);
  });

  it('still warns about a restricted fund below zero, and only about that', () => {
    expect(warn([], expense('f-pt', 'm-al', '10.000')).map((w) => w.code)).toEqual(['RESTRICTED_FUND_NEGATIVE']);
  });
});

describe('warnings only look at expenses', () => {
  it('gives none for an income, a transfer or an entry of a fund the church does not have', () => {
    const planned = planIncome({ funds, accounts }, { date: '2026-12-06', concept: 'Ingreso', amount: '1.000', fundId: 'f-pt', accountId: 'a-ef' });
    if (!planned.ok) throw new Error('invalid');

    expect(warn([], planned.entry)).toEqual([]);
    expect(warn([], { ...expense('f-pt', 'm-in', '1.000'), fundId: 'f-nope' })).toEqual([]);
  });
});

describe('restricted funds below zero in the ledger (story 33)', () => {
  it('lists the restricted funds whose balance is negative, so the ledger shows them in red', () => {
    const entries = [saved(expense('f-pt', 'm-in', '30.000')), saved(expense('f-gi', 'm-in', '5.000')), income('f-gn', '10.000')];

    expect(restrictedOverdrawn(funds, entries)).toEqual(['f-pt']);
    expect(ledger(funds, entries).byFund.find((row) => row.fundId === 'f-pt')?.balance).toBe(-3_000_000n);
  });

  it('is empty when no restricted fund is below zero', () => {
    expect(restrictedOverdrawn(funds, [income('f-pt', '30.000')])).toEqual([]);
  });
});

const transfer = (fromAccountId: string, toAccountId: string, amount: string): PlannedEntry => {
  const planned = planAccountTransfer({ funds, accounts }, { date: '2026-12-08', concept: '', amount, fundId: 'f-gn', fromAccountId, toAccountId });
  if (!planned.ok) throw new Error(planned.errors.join(' '));
  return planned.entry;
};

describe('warning: an expense or a transfer leaves an account below zero (spec 155, story 18)', () => {
  const book = (entries: Entry[]) => ({ accounts, entries });
  const inThree = [income('f-gn', '100.000', 'a-ef'), income('f-gn', '200.000', 'a-nt'), income('f-gn', '50.000', 'a-np')];

  it('warns when the account of an expense does not hold the amount, naming it and how far below zero it ends', () => {
    expect(accountWarnings(book(inThree), expense('f-gn', 'm-in', '110.000', 'a-np'))).toEqual([
      {
        code: 'ACCOUNT_NEGATIVE',
        message: 'Este gasto deja «Nequi del pastor» en \u2212$60.000. Revise que la plata salió de esa cuenta.',
      },
    ]);
  });

  it('looks only at the account the money leaves: the others holding enough does not matter', () => {
    expect(accountWarnings(book(inThree), expense('f-gn', 'm-in', '150.000', 'a-ef')).map((w) => w.message)).toEqual([
      'Este gasto deja «Efectivo» en \u2212$50.000. Revise que la plata salió de esa cuenta.',
    ]);
    expect(accountWarnings(book(inThree), expense('f-gn', 'm-in', '200.000', 'a-nt'))).toEqual([]);
  });

  it('warns when a transfer leaves its account of origin below zero, and never for the destination', () => {
    expect(accountWarnings(book(inThree), transfer('a-np', 'a-nt', '80.000'))).toEqual([
      { code: 'ACCOUNT_NEGATIVE', message: 'Este traslado deja «Nequi del pastor» en \u2212$30.000.' },
    ]);
    expect(accountWarnings(book(inThree), transfer('a-nt', 'a-np', '80.000'))).toEqual([]);
  });

  it('gives none for an income, nor for a transfer between funds, which stays in its account', () => {
    const fundTransfer: PlannedEntry = { ...expense('f-gn', 'm-in', '1.000', 'a-np'), type: 'FUND_TRANSFER', toFundId: 'f-pt', ministryId: null };
    expect(accountWarnings(book([]), income('f-gn', '1.000', 'a-np'))).toEqual([]);
    expect(accountWarnings(book([]), fundTransfer)).toEqual([]);
  });

  it('says the same words the form shows before saving', () => {
    expect(outflowWarning('EXPENSE', 'Nequi del pastor', -6_000_000n)).toBe(
      'Este gasto deja «Nequi del pastor» en \u2212$60.000. Revise que la plata salió de esa cuenta.',
    );
    expect(outflowWarning('ACCOUNT_TRANSFER', 'Efectivo', -100n)).toBe('Este traslado deja «Efectivo» en \u2212$1.');
    expect(outflowWarning('EXPENSE', 'Efectivo', 0n)).toBeNull();
  });
});

describe('accounts below zero in the ledger (spec 155, story 18)', () => {
  it('lists every account whose balance is negative, the third one included, in the order of the accounts', () => {
    const entries = [income('f-gn', '10.000', 'a-ef'), saved(expense('f-gn', 'm-in', '30.000', 'a-np')), saved(transfer('a-nt', 'a-ef', '5.000'))];

    expect(overdrawnAccounts(accounts, entries)).toEqual(['a-nt', 'a-np']);
  });

  it('is empty when every account holds its money', () => {
    expect(overdrawnAccounts(accounts, [income('f-gn', '10.000', 'a-np')])).toEqual([]);
  });
});
