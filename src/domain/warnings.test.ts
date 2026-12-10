import { describe, expect, it } from 'vitest';
import type { CatalogItem, MinistryKind } from './catalog';
import type { Fund } from './funds';
import type { MoneyAccount } from './accounts';
import { ledger, planAccountTransfer, planExpense, planIncome, type Entry, type NewEntry, type PlannedEntry } from './ledger';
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
const offerings = fund('f-of', 'Ofrendas', { kind: 'OFFERINGS' });
const building = fund('f-pt', 'Protemplo', { restricted: true });
const children = fund('f-gi', 'Gabinete infantil');
const funds = [titheOfTithes, offerings, building, children];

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

const income = (fundId: string, amount: string, accountId = 'a-ef'): Entry => {
  const planned = planIncome({ funds, accounts }, { date: '2026-12-06', concept: 'Ingreso de prueba', amount, fundId, accountId });
  if (!planned.ok) throw new Error(planned.errors.join(' '));
  return saved(planned.entry);
};

const warn = (entries: Entry[], entry: NewEntry) => expenseWarnings({ funds, ministries, entries }, entry);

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

  it('counts the whole book of the fund, transfers included, not only what the same channel holds', () => {
    const entries = [income('f-pt', '100.000'), income('f-of', '100.000')];

    expect(warn(entries, expense('f-pt', 'm-in', '100.000'))).toEqual([]);
  });
});

describe('warning: Alabanzas and the Diezmo de diezmos (story 34)', () => {
  it('warns when an expense of the ministry Alabanzas comes from another fund', () => {
    const warnings = warn([income('f-of', '200.000')], expense('f-of', 'm-al', '50.000'));

    expect(warnings).toEqual([
      {
        code: 'PRAISE_NOT_FROM_TITHE_OF_TITHES',
        message: 'El ministerio «Alabanzas» se paga con el Diezmo de diezmos y este gasto sale de «Ofrendas».',
      },
    ]);
  });

  it('warns when the Diezmo de diezmos pays another ministry', () => {
    const warnings = warn([income('f-dd', '200.000')], expense('f-dd', 'm-in', '50.000'));

    expect(warnings).toEqual([
      {
        code: 'TITHE_OF_TITHES_NOT_FOR_PRAISE',
        message: 'El Diezmo de diezmos se usa para el ministerio «Alabanzas» y este gasto es de «Infantil».',
      },
    ]);
  });

  it('does not warn when Alabanzas is paid from the Diezmo de diezmos', () => {
    expect(warn([income('f-dd', '200.000')], expense('f-dd', 'm-al', '50.000'))).toEqual([]);
  });

  it('finds the ministry by its kind, so renaming it changes no warning, and names it as it is called now', () => {
    const renamed = [item('m-al', 'Música', 'PRAISE'), infantil];
    const book = { funds, ministries: renamed, entries: [] };

    expect(expenseWarnings(book, expense('f-of', 'm-al', '1.000'))).toEqual([
      {
        code: 'PRAISE_NOT_FROM_TITHE_OF_TITHES',
        message: 'El ministerio «Música» se paga con el Diezmo de diezmos y este gasto sale de «Ofrendas».',
      },
    ]);
    expect(expenseWarnings(book, expense('f-dd', 'm-al', '1.000'))).toEqual([]);
    expect(expenseWarnings(book, expense('f-dd', 'm-in', '1.000'))).toEqual([
      {
        code: 'TITHE_OF_TITHES_NOT_FOR_PRAISE',
        message: 'El Diezmo de diezmos se usa para el ministerio «Música» y este gasto es de «Infantil».',
      },
    ]);
  });

  it('does not take another ministry called Alabanzas as the one of praise when one is already marked', () => {
    const book = {
      funds,
      ministries: [item('m-al', 'Música', 'PRAISE'), item('m-new', 'Alabanzas')],
      entries: [],
    };
    const fromOfferings = { ...expense('f-of', 'm-al', '1.000'), ministryId: 'm-new' };
    const fromTitheOfTithes = { ...expense('f-dd', 'm-al', '1.000'), ministryId: 'm-new' };

    expect(expenseWarnings(book, fromOfferings)).toEqual([]);
    expect(expenseWarnings(book, fromTitheOfTithes).map((w) => w.code)).toEqual(['TITHE_OF_TITHES_NOT_FOR_PRAISE']);
  });

  it('reports each warning that applies at once', () => {
    const restricted = [building, titheOfTithes, offerings];
    const warnings = expenseWarnings({ funds: restricted, ministries, entries: [] }, expense('f-pt', 'm-al', '10.000'));

    expect(warnings.map((w) => w.code)).toEqual(['RESTRICTED_FUND_NEGATIVE', 'PRAISE_NOT_FROM_TITHE_OF_TITHES']);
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
    const entries = [saved(expense('f-pt', 'm-in', '30.000')), saved(expense('f-gi', 'm-in', '5.000')), income('f-of', '10.000')];

    expect(restrictedOverdrawn(funds, entries)).toEqual(['f-pt']);
    expect(ledger(funds, entries).byFund.find((row) => row.fundId === 'f-pt')?.balance).toBe(-3_000_000n);
  });

  it('is empty when no restricted fund is below zero', () => {
    expect(restrictedOverdrawn(funds, [income('f-pt', '30.000')])).toEqual([]);
  });
});

const transfer = (fromAccountId: string, toAccountId: string, amount: string): PlannedEntry => {
  const planned = planAccountTransfer({ funds, accounts }, { date: '2026-12-08', concept: '', amount, fundId: 'f-of', fromAccountId, toAccountId });
  if (!planned.ok) throw new Error(planned.errors.join(' '));
  return planned.entry;
};

describe('warning: an expense or a transfer leaves an account below zero (spec 155, story 18)', () => {
  const book = (entries: Entry[]) => ({ accounts, entries });
  const inThree = [income('f-of', '100.000', 'a-ef'), income('f-of', '200.000', 'a-nt'), income('f-of', '50.000', 'a-np')];

  it('warns when the account of an expense does not hold the amount, naming it and how far below zero it ends', () => {
    expect(accountWarnings(book(inThree), expense('f-of', 'm-in', '110.000', 'a-np'))).toEqual([
      {
        code: 'ACCOUNT_NEGATIVE',
        message: 'Este gasto deja «Nequi del pastor» en \u2212$60.000. Revise que la plata salió de esa cuenta.',
      },
    ]);
  });

  it('looks only at the account the money leaves: the others holding enough does not matter', () => {
    expect(accountWarnings(book(inThree), expense('f-of', 'm-in', '150.000', 'a-ef')).map((w) => w.message)).toEqual([
      'Este gasto deja «Efectivo» en \u2212$50.000. Revise que la plata salió de esa cuenta.',
    ]);
    expect(accountWarnings(book(inThree), expense('f-of', 'm-in', '200.000', 'a-nt'))).toEqual([]);
  });

  it('warns when a transfer leaves its account of origin below zero, and never for the destination', () => {
    expect(accountWarnings(book(inThree), transfer('a-np', 'a-nt', '80.000'))).toEqual([
      { code: 'ACCOUNT_NEGATIVE', message: 'Este traslado deja «Nequi del pastor» en \u2212$30.000.' },
    ]);
    expect(accountWarnings(book(inThree), transfer('a-nt', 'a-np', '80.000'))).toEqual([]);
  });

  it('gives none for an income, nor for a transfer between funds, which stays in its account', () => {
    const fundTransfer: NewEntry = { ...expense('f-of', 'm-in', '1.000', 'a-np'), type: 'FUND_TRANSFER', toFundId: 'f-pt', ministryId: null };
    expect(accountWarnings(book([]), income('f-of', '1.000', 'a-np'))).toEqual([]);
    expect(accountWarnings(book([]), fundTransfer)).toEqual([]);
  });

  it('says the same words the form shows before saving', () => {
    expect(outflowWarning('EXPENSE', 'Nequi del pastor', -6_000_000n)).toBe(
      'Este gasto deja «Nequi del pastor» en \u2212$60.000. Revise que la plata salió de esa cuenta.',
    );
    expect(outflowWarning('CHANNEL_TRANSFER', 'Efectivo', -100n)).toBe('Este traslado deja «Efectivo» en \u2212$1.');
    expect(outflowWarning('EXPENSE', 'Efectivo', 0n)).toBeNull();
  });
});

describe('accounts below zero in the ledger (spec 155, story 18)', () => {
  it('lists every account whose balance is negative, the third one included, in the order of the accounts', () => {
    const entries = [income('f-of', '10.000', 'a-ef'), saved(expense('f-of', 'm-in', '30.000', 'a-np')), saved(transfer('a-nt', 'a-ef', '5.000'))];

    expect(overdrawnAccounts(accounts, entries)).toEqual(['a-nt', 'a-np']);
  });

  it('is empty when every account holds its money', () => {
    expect(overdrawnAccounts(accounts, [income('f-of', '10.000', 'a-np')])).toEqual([]);
  });
});
