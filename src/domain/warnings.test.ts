import { describe, expect, it } from 'vitest';
import type { CatalogItem, MinistryKind } from './catalog';
import type { Fund } from './funds';
import type { MoneyAccount } from './accounts';
import { planAccountTransfer, planExpense, planIncome, type Entry, type PlannedEntry } from './ledger';
import { accountWarnings, outflowWarning, overdrawnAccounts } from './warnings';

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

/** An offering in the fund General; in a set-aside fund, an old income recorded before issue 173. */
const income = (fundId: string, amount: string, accountId = 'a-ef'): Entry => {
  const planned = planIncome({ funds, accounts }, { date: '2026-12-06', concept: 'Ingreso de prueba', amount, fundId: general.id, incomeClass: 'OFFERING', accountId });
  if (!planned.ok) throw new Error(planned.errors.join(' '));
  return saved({ ...planned.entry, fundId, incomeClass: fundId === general.id ? 'OFFERING' : null });
};

const transfer = (fromAccountId: string, toAccountId: string, amount: string): PlannedEntry => {
  const planned = planAccountTransfer({ funds, accounts }, { date: '2026-12-08', concept: '', amount, fundId: 'f-gn', fromAccountId, toAccountId });
  if (!planned.ok) throw new Error(planned.errors.join(' '));
  return planned.entry;
};

describe('warning: an expense or a transfer leaves an account below zero (spec 155, story 18)', () => {
  const book = (entries: Entry[]) => ({ funds, accounts, entries });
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

  it('counts only the money of the fund General in the account: that of a set-aside fund is kept apart (issue 173)', () => {
    const entries = [income('f-gn', '100.000', 'a-np'), income('f-pt', '500.000', 'a-np')];

    expect(accountWarnings(book(entries), expense('f-gn', 'm-in', '150.000', 'a-np')).map((w) => w.message)).toEqual([
      'Este gasto deja «Nequi del pastor» en \u2212$50.000. Revise que la plata salió de esa cuenta.',
    ]);
  });

  it('takes the transfer of the distribution out of the account of the General', () => {
    const toTithes: Entry = { ...income('f-gn', '80.000', 'a-np'), type: 'FUND_TRANSFER', incomeClass: null, toFundId: 'f-dd' };
    const entries = [income('f-gn', '100.000', 'a-np'), toTithes];

    expect(accountWarnings(book(entries), expense('f-gn', 'm-in', '50.000', 'a-np')).map((w) => w.code)).toEqual(['ACCOUNT_NEGATIVE']);
  });

  it('gives none for an old expense of a set-aside fund being corrected: it does not touch the accounts of the General', () => {
    const old: PlannedEntry = { ...expense('f-gn', 'm-in', '900.000', 'a-np'), fundId: 'f-pt' };

    expect(accountWarnings(book([]), old)).toEqual([]);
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

    expect(overdrawnAccounts(funds, accounts, entries)).toEqual(['a-nt', 'a-np']);
  });

  it('is empty when every account holds its money', () => {
    expect(overdrawnAccounts(funds, accounts, [income('f-gn', '10.000', 'a-np')])).toEqual([]);
  });

  it('looks only at the fund General: an old expense of a set-aside fund leaves no account below zero (issue 173)', () => {
    const oldPayment: Entry = { ...saved(expense('f-gn', 'm-in', '30.000', 'a-np')), fundId: 'f-pt' };

    expect(overdrawnAccounts(funds, accounts, [income('f-gn', '10.000', 'a-np'), oldPayment])).toEqual([]);
  });
});
