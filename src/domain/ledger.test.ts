import { describe, expect, it } from 'vitest';
import type { Fund } from './funds';
import type { CatalogItem } from './catalog';
import {
  conceptForKind,
  entryInput,
  entryTitle,
  formProblems,
  ledger,
  ledgerByDay,
  planAccountTransfer,
  planEdit,
  planExpense,
  planIncome,
  planReversal,
  titheConcept,
  type Entry,
} from './ledger';
import type { MoneyAccount } from './accounts';
import type { Member } from './members';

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
const building = fund('f-pt', 'Protemplo');
const closed = fund('f-cl', 'Fondo viejo', { active: false });
const funds = [titheOfTithes, general, building, closed];

const member = (id: string, name: string, extra: Partial<Member> = {}): Member => ({ id, name, type: 'FAMILY', active: true, ...extra });
const rincon = member('m-1', 'Rincón Ortega');
const retired = member('m-2', 'Galvis Mora', { active: false });
const members = [rincon, retired];

const account = (id: string, name: string, extra: Partial<MoneyAccount> = {}): MoneyAccount => ({ id, name, kind: 'REGULAR', active: true, ...extra });
const cash = account('a-ef', 'Efectivo', { kind: 'CASH' });
const treasurerNequi = account('a-nt', 'Nequi del tesorero');
const pastorNequi = account('a-np', 'Nequi del pastor');
const oldAccount = account('a-old', 'Cuenta vieja', { active: false });
const accounts = [cash, treasurerNequi, pastorNequi, oldAccount];
const book = { funds, accounts };

const INCOME_IN_GENERAL = 'El ingreso va al fondo General: un fondo apartado solo recibe plata del reparto.';
const EXPENSE_FROM_GENERAL = 'El gasto sale del fondo General: lo que sale de un fondo apartado es una salida, en el libro del fondo.';
const TRANSFER_IN_GENERAL = 'El traslado entre cuentas es del fondo General: la plata de un fondo apartado no está en una cuenta.';

const valid = { date: '2026-12-06', concept: 'Ofrenda culto dominical', amount: '150.000', fundId: 'f-gn', incomeClass: 'OFFERING', accountId: 'a-ef' };

describe('planIncome', () => {
  it('plans an income with its real date, the concept cleaned up and the exact amount', () => {
    expect(planIncome(book, { ...valid, concept: '  Ofrenda   culto dominical ' })).toEqual({
      ok: true,
      entry: {
        type: 'INCOME',
        date: '2026-12-06',
        concept: 'Ofrenda culto dominical',
        amount: 15_000_000n,
        fundId: 'f-gn',
        incomeClass: 'OFFERING',
        accountId: 'a-ef',
        toAccountId: null,
        toFundId: null,
        memberId: null,
        ministryId: null,
        lineItemId: null,
        relatedParty: false,
      },
    });
  });

  it('takes any active account of the church, Efectivo or a digital one', () => {
    expect(planIncome(book, { ...valid, accountId: 'a-nt' })).toMatchObject({ ok: true, entry: { accountId: 'a-nt' } });
    expect(planIncome(book, { ...valid, accountId: 'a-np' })).toMatchObject({ ok: true, entry: { accountId: 'a-np' } });
  });

  it('takes a date of a fortnight already past (story 39)', () => {
    expect(planIncome(book, { ...valid, date: '2026-01-31' })).toMatchObject({ ok: true, entry: { date: '2026-01-31' } });
  });

  it('rejects a missing or impossible date', () => {
    for (const date of ['', '2026-02-30', '06/12/2026', '2026-13-01']) {
      expect(planIncome(book, { ...valid, date })).toEqual({ ok: false, errors: ['La fecha no es válida.'] });
    }
  });

  it('rejects a missing concept or one longer than 200 characters', () => {
    expect(planIncome(book, { ...valid, concept: '   ' })).toMatchObject({ ok: true, entry: { concept: 'Ofrenda' } });
    expect(planIncome(book, { ...valid, concept: '\u00a0' })).toMatchObject({ ok: true, entry: { concept: 'Ofrenda' } });
    expect(planIncome(book, { ...valid, concept: 'x'.repeat(201) })).toEqual({
      ok: false,
      errors: ['El concepto debe tener como máximo 200 caracteres.'],
    });
  });

  it('rejects an amount that is not whole pesos', () => {
    expect(planIncome(book, { ...valid, amount: '150,5' })).toEqual({
      ok: false,
      errors: ['El monto debe ser en pesos enteros, como 150.000.'],
    });
  });

  it('rejects a fund that does not exist, such as one of another church', () => {
    expect(planIncome(book, { ...valid, fundId: 'f-otra-iglesia' })).toEqual({
      ok: false,
      errors: ['El fondo no existe.'],
    });
  });

  it('takes an income only in the fund General: a set-aside fund receives money only from the distribution (issue 173)', () => {
    for (const fundId of ['f-pt', 'f-dd', 'f-cl']) {
      expect(planIncome(book, { ...valid, fundId, incomeClass: '' })).toEqual({ ok: false, errors: [INCOME_IN_GENERAL] });
    }
  });

  it('rejects an account that does not exist, such as one of another church', () => {
    expect(planIncome(book, { ...valid, accountId: 'a-otra-iglesia' })).toEqual({ ok: false, errors: ['La cuenta no existe.'] });
  });

  it('rejects a deactivated account', () => {
    expect(planIncome(book, { ...valid, accountId: 'a-old' })).toEqual({
      ok: false,
      errors: ['La cuenta «Cuenta vieja» está desactivada: reactívela o elija otra.'],
    });
  });

  it('reports every problem at once', () => {
    expect(planIncome(book, { date: '', concept: '', amount: '', fundId: '', accountId: '' })).toEqual({
      ok: false,
      errors: ['La fecha no es válida.', 'Falta el concepto.', 'Falta el monto.', 'Elija el fondo.', 'Elija la cuenta.'],
    });
  });
});

let order = 0;
const income = (date: string, amount: bigint, fundId: string, accountId: string, concept = 'Ingreso', memberId: string | null = null, incomeClass?: Entry['incomeClass']): Entry => ({
  id: `e-${++order}`,
  type: 'INCOME',
  ...(incomeClass && { incomeClass }),
  date,
  concept,
  amount,
  fundId,
  accountId,
  toFundId: null,
  toAccountId: null,
  memberId,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date(Date.UTC(2026, 11, 10, 0, 0, order)),
});

const expense = (
  date: string,
  amount: bigint,
  fundId: string,
  accountId: string,
  extra: Partial<Entry> = {},
): Entry => ({
  ...income(date, amount, fundId, accountId, 'Gasto'),
  type: 'EXPENSE',
  ministryId: 'm-adm',
  ...extra,
});

describe('ledger', () => {
  it('is empty, with every active fund and every active account at zero, before the first entry', () => {
    expect(ledger(funds, [], { accounts })).toEqual({
      rows: [],
      byAccount: [
        { accountId: 'a-ef', name: 'Efectivo', active: true, balance: 0n },
        { accountId: 'a-nt', name: 'Nequi del tesorero', active: true, balance: 0n },
        { accountId: 'a-np', name: 'Nequi del pastor', active: true, balance: 0n },
      ],
      total: 0n,
      relatedParty: { rows: [], total: 0n },
    });
  });

  it('adds each income to its fund and its account', () => {
    const entries = [
      income('2026-12-06', 15_000_000n, 'f-gn', 'a-ef'),
      income('2026-12-07', 8_000_000n, 'f-gn', 'a-nt'),
      income('2026-12-07', 20_000_000n, 'f-pt', 'a-np'),
      income('2026-12-08', 5_000_050n, 'f-pt', 'a-ef'),
    ];

    const { byAccount, total } = ledger(funds, entries, { accounts });

    expect(byAccount).toEqual([
      { accountId: 'a-ef', name: 'Efectivo', active: true, balance: 20_000_050n },
      { accountId: 'a-nt', name: 'Nequi del tesorero', active: true, balance: 8_000_000n },
      { accountId: 'a-np', name: 'Nequi del pastor', active: true, balance: 20_000_000n },
    ]);
    expect(total).toBe(48_000_050n);
  });

  it('keeps showing a deactivated account while it holds money, after the active ones', () => {
    const { byAccount, rows } = ledger(funds, [{ ...income('2026-12-01', 300_000n, 'f-gn', 'a-old') }], { accounts });

    expect(byAccount.at(-1)).toEqual({ accountId: 'a-old', name: 'Cuenta vieja', active: false, balance: 300_000n });
    expect(rows[0]).toMatchObject({ accountId: 'a-old', accountName: 'Cuenta vieja' });
  });

  it('lists the entries by real date, then in the order they were recorded, with the running balance', () => {
    const late = income('2026-12-07', 8_000_000n, 'f-gn', 'a-nt', 'Transferencia ofrenda');
    const first = income('2026-12-07', 1_000_000n, 'f-pt', 'a-ef', 'Ofrenda protemplo');
    const forgotten = income('2026-11-29', 15_000_000n, 'f-gn', 'a-ef', 'Ofrenda olvidada');

    expect(ledger(funds, [late, first, forgotten], { accounts }).rows).toEqual([
      {
        id: forgotten.id,
        type: 'INCOME',
        transfer: null,
        amount: 15_000_000n,
        date: '2026-11-29',
        concept: 'Ofrenda olvidada',
        fundId: 'f-gn',
        fundName: 'General',
        toFundId: null,
        accountId: 'a-ef',
        accountName: 'Efectivo',
        ministryId: null,
        ministryName: null,
        lineItemId: null,
        lineItemName: null,
        relatedParty: false,
        income: 15_000_000n,
        expense: null,
        net: 15_000_000n,
        balance: 15_000_000n,
        reconciled: false,
        reversal: null,
        reversed: false,
        reversible: false,
        memberId: null,
        memberName: null,
        anonymous: false,
      },
      {
        id: late.id,
        type: 'INCOME',
        transfer: null,
        amount: 8_000_000n,
        date: '2026-12-07',
        concept: 'Transferencia ofrenda',
        fundId: 'f-gn',
        fundName: 'General',
        toFundId: null,
        accountId: 'a-nt',
        accountName: 'Nequi del tesorero',
        ministryId: null,
        ministryName: null,
        lineItemId: null,
        lineItemName: null,
        relatedParty: false,
        income: 8_000_000n,
        expense: null,
        net: 8_000_000n,
        balance: 23_000_000n,
        reconciled: false,
        reversal: null,
        reversed: false,
        reversible: false,
        memberId: null,
        memberName: null,
        anonymous: false,
      },
      {
        id: first.id,
        type: 'INCOME',
        transfer: null,
        amount: 1_000_000n,
        date: '2026-12-07',
        concept: 'Ofrenda protemplo',
        fundId: 'f-pt',
        fundName: 'Protemplo',
        toFundId: null,
        accountId: 'a-ef',
        accountName: 'Efectivo',
        ministryId: null,
        ministryName: null,
        lineItemId: null,
        lineItemName: null,
        relatedParty: false,
        income: 1_000_000n,
        expense: null,
        net: 1_000_000n,
        balance: 24_000_000n,
        reconciled: false,
        reversal: null,
        reversed: false,
        reversible: false,
        memberId: null,
        memberName: null,
        anonymous: false,
      },
    ]);
  });

  it('names the fund of each row, an inactive one too', () => {
    const { rows } = ledger(funds, [income('2026-12-01', 300_000n, 'f-cl', 'a-ef')]);

    expect(rows[0].fundName).toBe('Fondo viejo');
  });
});

const item = (id: string, name: string, extra: Partial<CatalogItem> = {}): CatalogItem => ({
  id,
  name,
  active: true,
  protected: false,
  ...extra,
});

const ministries = [item('m-adm', 'Administración', { protected: true }), item('m-inf', 'Infantil'), item('m-old', 'Ministerio viejo', { active: false })];
const lineItems = [item('r-aseo', 'Aseo'), item('r-pap', 'Papelería'), item('r-old', 'Rubro viejo', { active: false })];
const catalogs = { funds, accounts, ministries, lineItems };

const validExpense = {
  date: '2026-12-08',
  concept: 'Pago del aseo del templo',
  amount: '120.000',
  fundId: 'f-gn',
  accountId: 'a-ef',
  ministryId: 'm-adm',
  lineItemId: 'r-aseo',
  relatedParty: false,
};

describe('planExpense', () => {
  it('plans an expense with its fund, ministry, account and line item', () => {
    expect(planExpense(catalogs, { ...validExpense, concept: '  Pago   del aseo del templo ' })).toEqual({
      ok: true,
      entry: {
        type: 'EXPENSE',
        date: '2026-12-08',
        concept: 'Pago del aseo del templo',
        amount: 12_000_000n,
        fundId: 'f-gn',
        accountId: 'a-ef',
        toAccountId: null,
        toFundId: null,
        memberId: null,
        ministryId: 'm-adm',
        lineItemId: 'r-aseo',
        relatedParty: false,
      },
    });
  });

  it('takes the line item as optional', () => {
    expect(planExpense(catalogs, { ...validExpense, lineItemId: '' })).toMatchObject({
      ok: true,
      entry: { lineItemId: null },
    });
  });

  it('marks a payment to a related party', () => {
    expect(planExpense(catalogs, { ...validExpense, relatedParty: true })).toMatchObject({
      ok: true,
      entry: { relatedParty: true },
    });
  });

  it('requires the ministry', () => {
    expect(planExpense(catalogs, { ...validExpense, ministryId: '' })).toEqual({ ok: false, errors: ['Elija el ministerio.'] });
  });

  it('rejects a ministry or a line item that does not exist, such as one of another church', () => {
    expect(planExpense(catalogs, { ...validExpense, ministryId: 'm-otra' })).toEqual({
      ok: false,
      errors: ['El ministerio no existe.'],
    });
    expect(planExpense(catalogs, { ...validExpense, lineItemId: 'r-otra' })).toEqual({
      ok: false,
      errors: ['El rubro no existe.'],
    });
  });

  it('rejects an inactive ministry or line item', () => {
    expect(planExpense(catalogs, { ...validExpense, ministryId: 'm-old' })).toEqual({
      ok: false,
      errors: ['El ministerio «Ministerio viejo» está inactivo: actívelo o elija otro.'],
    });
    expect(planExpense(catalogs, { ...validExpense, lineItemId: 'r-old' })).toEqual({
      ok: false,
      errors: ['El rubro «Rubro viejo» está inactivo: actívelo o elija otro.'],
    });
  });

  it('takes only a line item of payment, not one that transfers to a fund', () => {
    const toFund = { ...item('r-obra', 'Construcción'), type: 'TRANSFER' as const };

    expect(planExpense({ ...catalogs, lineItems: [...lineItems, toFund] }, { ...validExpense, lineItemId: 'r-obra' })).toEqual({
      ok: false,
      errors: ['El rubro «Construcción» traslada a un fondo: en un gasto elija un rubro de pago.'],
    });
  });

  it('applies the same rules as an income to date, concept, amount, fund and account', () => {
    expect(planExpense(catalogs, { ...validExpense, date: '2026-02-30', amount: '12,5', fundId: 'f-otra', accountId: 'a-otra', concept: '' })).toEqual({
      ok: false,
      errors: [
        'La fecha no es válida.',
        'Falta el concepto.',
        'El monto debe ser en pesos enteros, como 150.000.',
        'El fondo no existe.',
        'La cuenta no existe.',
      ],
    });
  });

  it('takes an expense only from the fund General: what leaves a set-aside fund is an outflow (issue 173)', () => {
    for (const fundId of ['f-pt', 'f-dd', 'f-cl']) {
      expect(planExpense(catalogs, { ...validExpense, fundId })).toEqual({ ok: false, errors: [EXPENSE_FROM_GENERAL] });
    }
  });

  it('reports every problem at once, ministry included', () => {
    expect(
      planExpense(catalogs, { date: '', concept: '', amount: '', fundId: '', accountId: '', ministryId: '', lineItemId: '', relatedParty: false }),
    ).toEqual({
      ok: false,
      errors: [
        'La fecha no es válida.',
        'Falta el concepto.',
        'Falta el monto.',
        'Elija el fondo.',
        'Elija la cuenta.',
        'Elija el ministerio.',
      ],
    });
  });
});

describe('ledger with expenses', () => {
  it('subtracts each expense from its fund and its account', () => {
    const entries = [
      income('2026-12-06', 15_000_000n, 'f-gn', 'a-ef'),
      income('2026-12-06', 8_000_000n, 'f-gn', 'a-nt'),
      expense('2026-12-08', 12_000_000n, 'f-gn', 'a-ef'),
      expense('2026-12-09', 1_000_050n, 'f-gn', 'a-np'),
    ];

    const { byAccount, total } = ledger(funds, entries, { ministries, lineItems, accounts });

    expect(byAccount.map((item) => [item.name, item.balance])).toEqual([
      ['Efectivo', 3_000_000n],
      ['Nequi del tesorero', 8_000_000n],
      ['Nequi del pastor', -1_000_050n],
    ]);
    expect(total).toBe(9_999_950n);
  });

  it('shows an expense in the expense column with its ministry and line item, and lowers the running balance', () => {
    const rows = ledger(
      funds,
      [
        income('2026-12-06', 15_000_000n, 'f-gn', 'a-ef'),
        expense('2026-12-08', 12_000_000n, 'f-gn', 'a-ef', { lineItemId: 'r-aseo', ministryId: 'm-inf' }),
      ],
      { ministries, lineItems },
    ).rows;

    expect(rows[1]).toMatchObject({
      concept: 'Gasto',
      income: null,
      expense: 12_000_000n,
      balance: 3_000_000n,
      ministryName: 'Infantil',
      lineItemName: 'Aseo',
      relatedParty: false,
    });
  });

  it('lets the book go below zero: balances never block', () => {
    const { total } = ledger(funds, [expense('2026-12-08', 500_000n, 'f-gn', 'a-ef')], { ministries, lineItems });

    expect(total).toBe(-500_000n);
  });

  it('lists apart the payments to related parties, with their total', () => {
    const paid = expense('2026-12-08', 2_000_000n, 'f-gn', 'a-ef', { relatedParty: true });
    const other = expense('2026-12-09', 700_000n, 'f-gn', 'a-ef');
    const second = expense('2026-12-10', 300_000n, 'f-gn', 'a-nt', { relatedParty: true });

    const { relatedParty, rows } = ledger(funds, [paid, other, second], { ministries, lineItems });

    expect(rows).toHaveLength(3);
    expect(relatedParty.rows.map((row) => row.id)).toEqual([paid.id, second.id]);
    expect(relatedParty.total).toBe(2_300_000n);
  });
});

describe('the rule of tithe and offering (story 23 and 24)', () => {
  const tithe = { ...valid, incomeClass: 'TITHE', concept: '', memberId: 'm-1' };

  it('asks an income of the fund General whether it is a tithe or an offering (issue 162)', () => {
    for (const incomeClass of [undefined, '', 'OTRA']) {
      expect(planIncome({ ...book, members }, { ...valid, incomeClass })).toEqual({ ok: false, errors: ['Elija Diezmo u Ofrenda.'] });
    }
  });

  it('takes a tithe or an offering only in the fund General, told by its kind and not by its name', () => {
    const message = INCOME_IN_GENERAL;
    expect(planIncome({ ...book, members }, { ...tithe, fundId: 'f-pt' })).toEqual({ ok: false, errors: [message] });
    expect(planIncome({ ...book, members }, { ...valid, fundId: 'f-dd' })).toEqual({ ok: false, errors: [message] });
    const renamed = { ...book, funds: [fund('f-gn', 'Fondo de la iglesia', { kind: 'GENERAL' }), fund('f-x', 'General')] };
    expect(planIncome(renamed, valid)).toMatchObject({ ok: true, entry: { fundId: 'f-gn', incomeClass: 'OFFERING' } });
    expect(planIncome(renamed, { ...valid, fundId: 'f-x' })).toEqual({ ok: false, errors: [message] });
  });

  it('plans a tithe with the member who gave it and the concept "Diezmo" when none is typed', () => {
    expect(planIncome({ ...book, members }, tithe)).toEqual({
      ok: true,
      entry: {
        type: 'INCOME',
        date: '2026-12-06',
        concept: 'Diezmo',
        amount: 15_000_000n,
        fundId: 'f-gn',
        incomeClass: 'TITHE',
        accountId: 'a-ef',
        toAccountId: null,
        toFundId: null,
        memberId: 'm-1',
        ministryId: null,
        lineItemId: null,
        relatedParty: false,
      },
    });
  });

  it('keeps the concept typed for a tithe', () => {
    expect(planIncome({ ...book, members }, { ...tithe, concept: 'Diezmo de diciembre' })).toMatchObject({
      ok: true,
      entry: { concept: 'Diezmo de diciembre' },
    });
  });

  it('plans an offering without a member and the concept "Ofrenda" when none is typed', () => {
    expect(planIncome({ ...book, members }, { ...valid, concept: '' })).toMatchObject({
      ok: true,
      entry: { concept: 'Ofrenda', fundId: 'f-gn', incomeClass: 'OFFERING', memberId: null },
    });
  });

  it('rejects a tithe with neither a member nor the anonymous mark', () => {
    const message = 'Elija el miembro o marque Anónimo.';
    expect(planIncome({ ...book, members }, { ...tithe, memberId: '' })).toEqual({ ok: false, errors: [message] });
    expect(planIncome({ ...book, members }, { ...tithe, memberId: undefined })).toEqual({ ok: false, errors: [message] });
  });

  it('rejects a member that is not in the church, such as one of another church', () => {
    expect(planIncome({ ...book, members }, { ...tithe, memberId: 'm-otra-iglesia' })).toEqual({
      ok: false,
      errors: ['El miembro no existe.'],
    });
  });

  it('rejects a deactivated member for a new tithe', () => {
    expect(planIncome({ ...book, members }, { ...tithe, memberId: 'm-2' })).toEqual({
      ok: false,
      errors: ['El miembro «Galvis Mora» está inactivo: actívelo o elija otro.'],
    });
  });

  it('plans an offering with the member who gave it, without the anonymous mark', () => {
    const planned = planIncome({ ...book, members }, { ...valid, concept: '', memberId: 'm-1' });

    expect(planned).toMatchObject({ ok: true, entry: { concept: 'Ofrenda', incomeClass: 'OFFERING', memberId: 'm-1' } });
    expect(planned.ok && planned.entry.anonymous).toBeUndefined();
  });

  it('rejects for an offering a member that does not exist or is deactivated, as for a tithe', () => {
    expect(planIncome({ ...book, members }, { ...valid, memberId: 'm-otra-iglesia' })).toEqual({
      ok: false,
      errors: ['El miembro no existe.'],
    });
    expect(planIncome({ ...book, members }, { ...valid, memberId: 'm-2' })).toEqual({
      ok: false,
      errors: ['El miembro «Galvis Mora» está inactivo: actívelo o elija otro.'],
    });
  });

  it('still rejects an anonymous offering: only a tithe is anonymous', () => {
    expect(planIncome({ ...book, members }, { ...valid, anonymous: true })).toEqual({
      ok: false,
      errors: ['Solo un diezmo puede ser anónimo.'],
    });
  });

  it('still rejects a member on an income of a fund apart, which has no class', () => {
    expect(planIncome({ ...book, members }, { ...valid, fundId: 'f-pt', incomeClass: '', memberId: 'm-1' })).toMatchObject({ ok: false });
  });

});

describe('the ledger with members', () => {
  it('shows the member of a tithe next to its entry, and none on an offering', () => {
    const tithe = income('2026-12-06', 10_000_000n, 'f-gn', 'a-nt', 'Diezmo', 'm-1');
    const offering = income('2026-12-06', 5_000_000n, 'f-gn', 'a-ef', 'Ofrenda');

    const { rows } = ledger(funds, [tithe, offering], { members });

    expect(rows[0]).toMatchObject({ concept: 'Diezmo', memberId: 'm-1', memberName: 'Rincón Ortega' });
    expect(rows[1]).toMatchObject({ concept: 'Ofrenda', memberId: null, memberName: null });
  });

  it('shows the member of an offering as well, and its title carries the name', () => {
    const offering = income('2026-12-06', 5_000_000n, 'f-gn', 'a-ef', 'Ofrenda', 'm-1', 'OFFERING');
    const { rows } = ledger(funds, [offering], { members });

    expect(rows[0]).toMatchObject({ memberId: 'm-1', memberName: 'Rincón Ortega', anonymous: false });
    expect(entryTitle(rows[0])).toBe('Ofrenda · Rincón Ortega');
  });

  it('keeps showing a deactivated member on the tithes they gave', () => {
    const tithe = income('2026-12-06', 10_000_000n, 'f-gn', 'a-ef', 'Diezmo', 'm-2');
    expect(ledger(funds, [tithe], { members }).rows[0]).toMatchObject({ memberName: 'Galvis Mora' });
  });
});

const validAccountTransfer = {
  date: '2026-12-09',
  concept: 'Paso al Nequi del pastor',
  amount: '300.000',
  fundId: 'f-gn',
  fromAccountId: 'a-nt',
  toAccountId: 'a-np',
};

describe('planAccountTransfer', () => {
  it('plans one entry with the account of origin and the account of destination, in one fund', () => {
    expect(planAccountTransfer(book, validAccountTransfer)).toEqual({
      ok: true,
      entry: {
        type: 'ACCOUNT_TRANSFER',
        date: '2026-12-09',
        concept: 'Paso al Nequi del pastor',
        amount: 30_000_000n,
        fundId: 'f-gn',
        toFundId: null,
        accountId: 'a-nt',
        toAccountId: 'a-np',
        memberId: null,
        ministryId: null,
        lineItemId: null,
        relatedParty: false,
      },
    });
  });

  it('takes the cash to a digital account, and back', () => {
    expect(planAccountTransfer(book, { ...validAccountTransfer, fromAccountId: 'a-ef' })).toMatchObject({
      ok: true,
      entry: { accountId: 'a-ef', toAccountId: 'a-np' },
    });
    expect(planAccountTransfer(book, { ...validAccountTransfer, toAccountId: 'a-ef' })).toMatchObject({
      ok: true,
      entry: { accountId: 'a-nt', toAccountId: 'a-ef' },
    });
  });

  it('fills the concept in when none is typed', () => {
    expect(planAccountTransfer(book, { ...validAccountTransfer, concept: '  ' })).toMatchObject({
      ok: true,
      entry: { concept: 'Traslado entre cuentas' },
    });
  });

  it('rejects a transfer from an account to itself', () => {
    expect(planAccountTransfer(book, { ...validAccountTransfer, toAccountId: 'a-nt' })).toEqual({
      ok: false,
      errors: ['La cuenta de origen y la de destino deben ser distintas.'],
    });
  });

  it('rejects a missing, unknown or deactivated account and a missing, unknown or inactive fund', () => {
    expect(planAccountTransfer(book, { ...validAccountTransfer, fromAccountId: '', toAccountId: '' })).toEqual({
      ok: false,
      errors: ['Elija la cuenta de origen.', 'Elija la cuenta de destino.'],
    });
    expect(planAccountTransfer(book, { ...validAccountTransfer, fromAccountId: 'a-otra', toAccountId: 'a-old' })).toEqual({
      ok: false,
      errors: ['La cuenta de origen no existe.', 'La cuenta «Cuenta vieja» está desactivada: reactívela o elija otra.'],
    });
    expect(planAccountTransfer(book, { ...validAccountTransfer, fundId: '' })).toEqual({ ok: false, errors: ['Elija el fondo.'] });
    expect(planAccountTransfer(book, { ...validAccountTransfer, fundId: 'f-otra' })).toEqual({ ok: false, errors: ['El fondo no existe.'] });
  });

  it('moves only the money of the fund General: that of a set-aside fund is in no account (issue 173)', () => {
    for (const fundId of ['f-pt', 'f-dd', 'f-cl']) {
      expect(planAccountTransfer(book, { ...validAccountTransfer, fundId })).toEqual({ ok: false, errors: [TRANSFER_IN_GENERAL] });
    }
  });
});

const fundTransfer = (date: string, amount: bigint, fundId: string, toFundId: string, accountId = 'a-ef'): Entry => ({
  ...income(date, amount, fundId, accountId, 'Traslado entre fondos'),
  type: 'FUND_TRANSFER',
  toFundId,
});

const accountTransfer = (date: string, amount: bigint, fundId: string, accountId: string, toAccountId: string): Entry => ({
  ...income(date, amount, fundId, accountId, 'Traslado entre cuentas'),
  type: 'ACCOUNT_TRANSFER',
  toAccountId,
});

describe('ledger with transfers', () => {
  const base = [income('2026-12-06', 50_000_000n, 'f-gn', 'a-ef'), income('2026-12-06', 10_000_000n, 'f-pt', 'a-nt')];
  const balances = (book: ReturnType<typeof ledger>) => book.byAccount.map((item) => [item.name, item.balance]);

  it('moves money between two funds: their balances change and the total and the accounts do not', () => {
    const before = ledger(funds, base, { accounts });
    const after = ledger(funds, [...base, fundTransfer('2026-12-09', 12_000_050n, 'f-gn', 'f-pt', 'a-ef')], { accounts });

    expect(after.total).toBe(before.total);
    expect(after.byAccount).toEqual(before.byAccount);
  });

  it('moves money between two accounts: their balances change and the fund, the total and the third account do not', () => {
    const before = ledger(funds, base, { accounts });
    const after = ledger(funds, [...base, accountTransfer('2026-12-09', 4_000_000n, 'f-pt', 'a-nt', 'a-np')], { accounts });

    expect(balances(after)).toEqual([
      ['Efectivo', 50_000_000n],
      ['Nequi del tesorero', 6_000_000n],
      ['Nequi del pastor', 4_000_000n],
    ]);
    expect(after.total).toBe(before.total);
  });

  it('shows a transfer as one row with no income or expense and the origin and destination', () => {
    const { rows } = ledger(
      funds,
      [...base, fundTransfer('2026-12-09', 12_000_000n, 'f-gn', 'f-pt'), accountTransfer('2026-12-10', 1_000_000n, 'f-pt', 'a-nt', 'a-np')],
      { accounts },
    );

    expect(rows).toHaveLength(4);
    expect(rows[2]).toMatchObject({
      type: 'FUND_TRANSFER',
      amount: 12_000_000n,
      income: null,
      expense: null,
      balance: 60_000_000n,
      fundName: 'General',
      accountName: 'Efectivo',
      transfer: { toFundName: 'Protemplo', toAccountId: null, toAccountName: null },
    });
    expect(rows[3]).toMatchObject({
      type: 'ACCOUNT_TRANSFER',
      amount: 1_000_000n,
      income: null,
      expense: null,
      accountId: 'a-nt',
      accountName: 'Nequi del tesorero',
      transfer: { toFundName: null, toAccountId: 'a-np', toAccountName: 'Nequi del pastor' },
    });
    expect(rows[0].transfer).toBeNull();
    expect(rows[0]).toMatchObject({ amount: 50_000_000n, income: 50_000_000n });
  });

  it('reads a reversed transfer between accounts from the destination back to the origin', () => {
    const original = { ...accountTransfer('2026-12-09', 4_000_000n, 'f-pt', 'a-nt', 'a-np'), reconciliationId: 'c-1' };
    const reversal: Entry = { ...original, id: 'rev-1', type: 'REVERSAL', reconciliationId: null, reversesId: original.id, reversedType: 'ACCOUNT_TRANSFER' };
    const after = ledger(funds, [...base, original, reversal], { accounts });

    expect(after.rows.at(-1)).toMatchObject({ accountId: 'a-np', transfer: { toAccountId: 'a-nt', toAccountName: 'Nequi del tesorero' } });
    expect(balances(after)).toEqual(balances(ledger(funds, base, { accounts })));
  });

  it('lets an account go below zero: balances never block', () => {
    const { byAccount } = ledger(funds, [accountTransfer('2026-12-09', 1_000n, 'f-gn', 'a-np', 'a-nt')], { accounts });

    expect(byAccount).toContainEqual({ accountId: 'a-np', name: 'Nequi del pastor', active: true, balance: -1_000n });
  });
});

describe('the book of the fund General (issue 173)', () => {
  const general = { accounts, ministries, lineItems, fundId: 'f-gn' };
  const offering = income('2026-12-06', 50_000_000n, 'f-gn', 'a-ef', 'Ofrenda');
  const transferIn = income('2026-12-06', 2_000_000n, 'f-gn', 'a-nt', 'Transferencia');
  const toTithes = fundTransfer('2026-12-07', 5_000_000n, 'f-gn', 'f-dd', 'a-ef');
  const oldBuilding = income('2026-12-01', 10_000_000n, 'f-pt', 'a-nt', 'Ofrenda protemplo');
  const oldPayment = expense('2026-12-02', 3_000_000n, 'f-pt', 'a-nt', { relatedParty: true });
  const betweenSetAside = fundTransfer('2026-12-03', 1_000_000n, 'f-pt', 'f-dd', 'a-nt');
  const entries = [offering, transferIn, toTithes, oldBuilding, oldPayment, betweenSetAside];

  it('shows only what moves the fund General: the old entries of a set-aside fund go to the book of their fund', () => {
    const { rows } = ledger(funds, entries, general);

    expect(rows.map((row) => row.id)).toEqual([offering.id, transferIn.id, toTithes.id]);
  });

  it('shows the transfer of the distribution as money that leaves the General, and adds up the balance of the General', () => {
    const { rows, total } = ledger(funds, entries, general);

    expect(rows.at(-1)).toMatchObject({
      type: 'FUND_TRANSFER',
      amount: 5_000_000n,
      income: null,
      expense: 5_000_000n,
      net: -5_000_000n,
      balance: 47_000_000n,
      fundName: 'General',
      transfer: { toFundName: 'Diezmo de diezmos', toAccountId: null, toAccountName: null },
    });
    expect(total).toBe(47_000_000n);
  });

  it('says what each account holds of the General only: the money of the funds is kept apart', () => {
    const { byAccount } = ledger(funds, entries, general);

    expect(byAccount.map((item) => [item.name, item.balance])).toEqual([
      ['Efectivo', 45_000_000n],
      ['Nequi del tesorero', 2_000_000n],
      ['Nequi del pastor', 0n],
    ]);
  });

  it('gives the money back to the General when the transfer of the distribution is reversed', () => {
    const taken = { ...toTithes, reconciliationId: 'c-1' };
    const reversal: Entry = { ...taken, id: 'rev-2', type: 'REVERSAL', date: '2026-12-09', reconciliationId: null, reversesId: taken.id, reversedType: 'FUND_TRANSFER' };

    const { rows, total } = ledger(funds, [offering, taken, reversal], general);

    expect(rows.at(-1)).toMatchObject({ income: 5_000_000n, expense: null, net: 5_000_000n, balance: 50_000_000n });
    expect(total).toBe(50_000_000n);
  });

  it('moves the money of the General between two accounts without changing its balance', () => {
    const { rows, byAccount } = ledger(funds, [offering, accountTransfer('2026-12-08', 4_000_000n, 'f-gn', 'a-ef', 'a-np')], general);

    expect(rows.at(-1)).toMatchObject({ income: null, expense: null, net: 0n, balance: 50_000_000n });
    expect(byAccount.map((item) => item.balance)).toEqual([46_000_000n, 0n, 4_000_000n]);
  });

  it('lists apart only the payments to related parties of the General', () => {
    const paid = expense('2026-12-08', 2_000_000n, 'f-gn', 'a-ef', { relatedParty: true });

    expect(ledger(funds, [...entries, paid], general).relatedParty).toMatchObject({ rows: [{ id: paid.id }], total: 2_000_000n });
  });
});

describe('editing a pending entry (story 35)', () => {
  const catalogs = {
    funds,
    accounts,
    members,
    ministries: [{ id: 'mi-1', name: 'Damas', active: true, protected: false }, { id: 'mi-2', name: 'Caballeros', active: false, protected: false }],
    lineItems: [{ id: 'ru-1', name: 'Papelería', active: true, protected: false }],
  };
  const recordedAt = new Date('2026-12-06T15:00:00Z');
  const income: Entry = {
    id: 'e-1', type: 'INCOME', date: '2026-12-06', concept: 'Ofrenda culto dominical', amount: 15_000_000n,
    fundId: 'f-gn', incomeClass: 'OFFERING', accountId: 'a-ef', toAccountId: null, toFundId: null, memberId: null, ministryId: null,
    lineItemId: null, relatedParty: false, recordedAt,
  };
  const expense: Entry = {
    ...income, id: 'e-2', type: 'EXPENSE', concept: 'Resmas', amount: 4_500_000n, fundId: 'f-pt', incomeClass: null,
    ministryId: 'mi-1', lineItemId: 'ru-1', relatedParty: true,
  };
  const tithe: Entry = { ...income, id: 'e-3', concept: 'Diezmo', incomeClass: 'TITHE', memberId: 'm-1' };

  it('turns an entry into the form values, so the form starts with what is saved', () => {
    expect(entryInput(income)).toEqual({
      date: '2026-12-06', concept: 'Ofrenda culto dominical', amount: '150.000', fundId: 'f-gn', incomeClass: 'OFFERING', accountId: 'a-ef',
      memberId: '', ministryId: '', lineItemId: '', relatedParty: false,
    });
    expect(entryInput(expense)).toMatchObject({ amount: '45.000', ministryId: 'mi-1', lineItemId: 'ru-1', relatedParty: true });
    expect(entryInput(tithe)).toMatchObject({ memberId: 'm-1', incomeClass: 'TITHE' });
    expect(entryInput(expense)).toMatchObject({ incomeClass: '' });
  });

  it('plans the edited income with the same rules as a new one and keeps its type', () => {
    expect(planEdit(catalogs, income, { ...entryInput(income), amount: '200.000', accountId: 'a-np', concept: ' Ofrenda   corregida ' })).toEqual({
      ok: true,
      entry: {
        type: 'INCOME', date: '2026-12-06', concept: 'Ofrenda corregida', amount: 20_000_000n, fundId: 'f-gn', incomeClass: 'OFFERING',
        accountId: 'a-np', toAccountId: null, toFundId: null, memberId: null, ministryId: null,
        lineItemId: null, relatedParty: false,
      },
    });
  });

  it('plans the edited expense with its ministry, line item and related-party mark', () => {
    expect(planEdit(catalogs, expense, { ...entryInput(expense), lineItemId: '', relatedParty: false, ministryId: 'mi-1' })).toMatchObject({
      ok: true,
      entry: { type: 'EXPENSE', ministryId: 'mi-1', lineItemId: null, relatedParty: false, memberId: null },
    });
  });

  it('keeps asking a tithe for its member, and lets an offering have one or none', () => {
    expect(planEdit(catalogs, tithe, { ...entryInput(tithe), memberId: '' })).toMatchObject({ ok: false });
    expect(planEdit(catalogs, income, { ...entryInput(income), memberId: 'm-1' })).toMatchObject({ ok: true, entry: { memberId: 'm-1' } });
  });

  it('assigns, changes and removes the member of a pending offering', () => {
    const given: Entry = { ...income, memberId: 'm-1' };
    expect(planEdit(catalogs, given, { ...entryInput(given), memberId: '' })).toMatchObject({ ok: true, entry: { memberId: null } });
    expect(planEdit(catalogs, given, entryInput(given))).toMatchObject({ ok: true, entry: { memberId: 'm-1' } });
  });

  it('keeps the member when a pending entry changes between tithe and offering', () => {
    const given: Entry = { ...income, memberId: 'm-1' };
    expect(planEdit(catalogs, given, { ...entryInput(given), incomeClass: 'TITHE', concept: '' })).toMatchObject({
      ok: true,
      entry: { incomeClass: 'TITHE', memberId: 'm-1', concept: 'Diezmo' },
    });
    expect(planEdit(catalogs, tithe, { ...entryInput(tithe), incomeClass: 'OFFERING', concept: '' })).toMatchObject({
      ok: true,
      entry: { incomeClass: 'OFFERING', memberId: 'm-1', concept: 'Ofrenda' },
    });
  });

  it('keeps the deactivated member an offering already had', () => {
    const given: Entry = { ...income, memberId: 'm-2' };
    expect(planEdit(catalogs, given, { ...entryInput(given), amount: '10.000' })).toMatchObject({ ok: true, entry: { memberId: 'm-2' } });
  });

  it('turns an offering into a tithe while pending: the class is chosen again', () => {
    expect(planEdit(catalogs, income, { ...entryInput(income), incomeClass: 'TITHE', memberId: 'm-1', concept: '' })).toMatchObject({
      ok: true,
      entry: { fundId: 'f-gn', incomeClass: 'TITHE', memberId: 'm-1', concept: 'Diezmo' },
    });
  });

  it('reports every problem at once, as a new entry does', () => {
    expect(planEdit(catalogs, expense, { ...entryInput(expense), amount: '1,5', ministryId: 'mi-2', concept: '' })).toEqual({
      ok: false,
      errors: ['Falta el concepto.', 'El monto debe ser en pesos enteros, como 150.000.', 'El ministerio «Caballeros» está inactivo: actívelo o elija otro.'],
    });
  });

  it('keeps what the entry already has even if it was deactivated since: only a new choice must be active', () => {
    const old: Entry = { ...expense, fundId: 'f-cl', ministryId: 'mi-2', accountId: 'a-old' };
    expect(planEdit(catalogs, old, { ...entryInput(old), amount: '50.000' })).toMatchObject({
      ok: true,
      entry: { fundId: 'f-cl', ministryId: 'mi-2', accountId: 'a-old' },
    });
    const retiredTithe: Entry = { ...tithe, memberId: 'm-2' };
    expect(planEdit(catalogs, retiredTithe, { ...entryInput(retiredTithe), concept: 'Diezmo corregido' })).toMatchObject({ ok: true, entry: { memberId: 'm-2' } });
    expect(planEdit(catalogs, expense, { ...entryInput(expense), ministryId: 'mi-2' })).toMatchObject({ ok: false });
    expect(planEdit(catalogs, expense, { ...entryInput(expense), accountId: 'a-old' })).toMatchObject({ ok: false });
    expect(planEdit(catalogs, tithe, { ...entryInput(tithe), memberId: 'm-2' })).toMatchObject({ ok: false });
  });

  it('corrects an old pending expense of a set-aside fund in its fund, or moves it to the General, but not to another set-aside fund (issue 173)', () => {
    expect(planEdit(catalogs, expense, { ...entryInput(expense), amount: '50.000' })).toMatchObject({ ok: true, entry: { fundId: 'f-pt' } });
    expect(planEdit(catalogs, expense, { ...entryInput(expense), fundId: 'f-gn' })).toMatchObject({ ok: true, entry: { fundId: 'f-gn' } });
    expect(planEdit(catalogs, expense, { ...entryInput(expense), fundId: 'f-dd' })).toEqual({ ok: false, errors: [EXPENSE_FROM_GENERAL] });
    expect(planEdit(catalogs, income, { ...entryInput(income), fundId: 'f-pt', incomeClass: '' })).toEqual({ ok: false, errors: [INCOME_IN_GENERAL] });
  });

  it('does not edit a transfer: it is deleted and recorded again', () => {
    const transfer: Entry = { ...income, id: 'e-4', type: 'FUND_TRANSFER', toFundId: 'f-pt' };
    expect(planEdit(catalogs, transfer, entryInput(transfer))).toEqual({
      ok: false,
      errors: ['Un traslado no se edita: bórrelo y regístrelo de nuevo.'],
    });
  });
});

describe('the ledger, the most recent first (ALF-29)', () => {
  it('groups the rows by real date, the most recent day first and the last recorded first within a day, keeping each running balance', () => {
    const older = income('2026-12-06', 1_000_000n, 'f-gn', 'a-ef', 'Ofrenda del 6');
    const morning = income('2026-12-07', 2_000_000n, 'f-gn', 'a-ef', 'Ofrenda de la mañana');
    const evening = income('2026-12-07', 3_000_000n, 'f-gn', 'a-nt', 'Ofrenda de la noche');
    const { rows } = ledger(funds, [evening, older, morning]);

    const days = ledgerByDay(rows);

    expect(days.map((day) => day.date)).toEqual(['2026-12-07', '2026-12-06']);
    expect(days[0].rows.map((row) => [row.concept, row.balance])).toEqual([
      ['Ofrenda de la noche', 6_000_000n],
      ['Ofrenda de la mañana', 3_000_000n],
    ]);
    expect(days[1].rows.map((row) => [row.concept, row.balance])).toEqual([['Ofrenda del 6', 1_000_000n]]);
  });

  it('has no days for an empty book', () => {
    expect(ledgerByDay([])).toEqual([]);
  });
});

describe('conceptForKind: the concept fills itself in for a tithe or an offering (ALF-29)', () => {
  it('writes "Diezmo" or "Ofrenda" in an empty concept', () => {
    expect(conceptForKind('', null, 'TITHE')).toBe('Diezmo');
    expect(conceptForKind('  ', null, 'OFFERING')).toBe('Ofrenda');
  });

  it('changes the concept it wrote itself when the choice changes', () => {
    expect(conceptForKind('Diezmo', 'TITHE', 'OFFERING')).toBe('Ofrenda');
    expect(conceptForKind('Ofrenda', 'OFFERING', 'OTHER')).toBe('');
  });

  it('keeps a concept the treasurer typed or changed', () => {
    expect(conceptForKind('Diezmo de diciembre', 'TITHE', 'OFFERING')).toBe('Diezmo de diciembre');
    expect(conceptForKind('Venta de empanadas', null, 'OFFERING')).toBe('Venta de empanadas');
    expect(conceptForKind('Venta de empanadas', 'OTHER', 'TITHE')).toBe('Venta de empanadas');
  });

  it('leaves an empty concept empty for an income that is neither a tithe nor an offering', () => {
    expect(conceptForKind('', null, 'OTHER')).toBe('');
  });
});

describe('formProblems: what the form marks in red before saving (ALF-29)', () => {
  const blank = { date: '2026-12-06', concept: '', amount: '', fundId: '', accountId: 'a-ef', memberId: '', ministryId: '', lineItemId: '', relatedParty: false };

  it('marks every missing field of an income at once, with the words of the Design', () => {
    expect(formProblems('INCOME', blank, funds)).toEqual({
      amount: 'Escriba un monto mayor que cero.',
      fund: 'Elija el fondo.',
      concept: 'Escriba el concepto.',
    });
  });

  it('asks a tithe for its member and not for the concept, which fills itself in', () => {
    expect(formProblems('INCOME', { ...blank, amount: '350.000', fundId: 'f-gn', incomeClass: 'TITHE' }, funds)).toEqual({
      member: 'Elija el miembro o marque Anónimo.',
    });
    expect(formProblems('INCOME', { ...blank, amount: '350.000', fundId: 'f-gn', incomeClass: 'TITHE', memberId: 'm-1' }, funds)).toEqual({});
  });

  it('asks an offering for nothing more: it carries no member and its concept fills itself in', () => {
    expect(formProblems('INCOME', { ...blank, amount: '90.000', fundId: 'f-gn', incomeClass: 'OFFERING' }, funds)).toEqual({});
  });

  it('asks an income of the fund General to choose Diezmo or Ofrenda, where the fund is chosen', () => {
    expect(formProblems('INCOME', { ...blank, amount: '90.000', fundId: 'f-gn', concept: 'Venta' }, funds)).toEqual({ fund: 'Elija el fondo.' });
  });

  it('asks an expense for its ministry and its concept, even on the fund General', () => {
    expect(formProblems('EXPENSE', { ...blank, amount: '0', fundId: 'f-gn' }, funds)).toEqual({
      amount: 'Escriba un monto mayor que cero.',
      ministry: 'Elija el ministerio que gasta.',
      concept: 'Escriba el concepto.',
    });
  });

  it('asks for the account when none is chosen', () => {
    expect(formProblems('INCOME', { ...blank, amount: '1.000', fundId: 'f-gn', incomeClass: 'OFFERING', accountId: '' }, funds)).toEqual({
      account: 'Elija la cuenta.',
    });
  });

  it('says how much is too much', () => {
    expect(formProblems('INCOME', { ...blank, amount: '9.999.999.999.999', fundId: 'f-gn', incomeClass: 'OFFERING' }, funds).amount).toMatch(/^El monto no puede pasar de/);
  });
});

describe('the anonymous tithe (spec 113, stories 27 to 33)', () => {
  const anonymous = { ...valid, incomeClass: 'TITHE', concept: '', memberId: '', anonymous: true };
  const saved = (extra: Partial<Entry> = {}): Entry => ({
    id: 'a-1', type: 'INCOME', date: '2026-12-06', concept: 'Diezmo anónimo', amount: 15_000_000n, fundId: 'f-gn', incomeClass: 'TITHE',
    accountId: 'a-ef', toAccountId: null, toFundId: null, memberId: null, anonymous: true, ministryId: null,
    lineItemId: null, relatedParty: false, recordedAt: new Date('2026-12-06T15:00:00Z'), ...extra,
  });
  const catalogs = { funds, accounts, members, ministries: [], lineItems: [] };

  it('is a tithe of the fund General without a member, in any account', () => {
    for (const accountId of ['a-ef', 'a-nt', 'a-np']) {
      expect(planIncome({ ...book, members }, { ...anonymous, accountId })).toMatchObject({
        ok: true,
        entry: { concept: 'Diezmo anónimo', fundId: 'f-gn', incomeClass: 'TITHE', accountId, memberId: null, anonymous: true },
      });
    }
  });

  it('does not carry a member: marked and with one, it is refused', () => {
    expect(planIncome({ ...book, members }, { ...anonymous, memberId: 'm-1' })).toEqual({
      ok: false,
      errors: ['Un diezmo anónimo no lleva miembro.'],
    });
  });

  it('is only a tithe: an offering does not take the mark, and another fund takes no income', () => {
    expect(planIncome({ ...book, members }, { ...anonymous, incomeClass: 'OFFERING', concept: 'Sobre' })).toEqual({
      ok: false,
      errors: ['Solo un diezmo puede ser anónimo.'],
    });
    expect(planIncome({ ...book, members }, { ...anonymous, fundId: 'f-pt', incomeClass: '', concept: 'Sobre' })).toEqual({
      ok: false,
      errors: [INCOME_IN_GENERAL],
    });
  });

  it('writes its concept itself, and keeps one the treasurer typed', () => {
    expect(titheConcept('', true)).toBe('Diezmo anónimo');
    expect(titheConcept('Diezmo', true)).toBe('Diezmo anónimo');
    expect(titheConcept('Diezmo anónimo', false)).toBe('Diezmo');
    expect(titheConcept('Sobre azul', true)).toBe('Sobre azul');
    expect(conceptForKind('Diezmo anónimo', 'TITHE', 'OFFERING')).toBe('Ofrenda');
    expect(planIncome({ ...book, members }, { ...anonymous, concept: 'Diezmo' })).toMatchObject({
      entry: { concept: 'Diezmo anónimo' },
    });
  });

  it('is told apart from one that is only missing its member on the form', () => {
    const blank = { date: '2026-12-06', concept: '', amount: '1.000', fundId: 'f-gn', incomeClass: 'TITHE', accountId: 'a-ef', memberId: '', ministryId: '', lineItemId: '', relatedParty: false };
    expect(formProblems('INCOME', { ...blank, anonymous: true }, funds)).toEqual({});
  });

  it('takes a member while pending, and loses the mark and the concept the app wrote', () => {
    expect(entryInput(saved())).toMatchObject({ anonymous: true, memberId: '' });

    const planned = planEdit(catalogs, saved(), { ...entryInput(saved()), anonymous: false, memberId: 'm-1' });

    expect(planned).toMatchObject({ ok: true, entry: { memberId: 'm-1', concept: 'Diezmo' } });
    expect(planned.ok && planned.entry.anonymous).toBeFalsy();
  });

  it('once reconciled it is only reversed, and the reversal keeps the mark', () => {
    const original = saved({ reconciliationId: 'r-1' });

    expect(planEdit(catalogs, original, entryInput(original))).toMatchObject({ ok: false });
    expect(planReversal([original], original, { reason: 'Repetido', date: '2026-12-12' })).toMatchObject({
      ok: true,
      entry: { memberId: null, anonymous: true, incomeClass: 'TITHE', concept: 'Anulación: Diezmo anónimo' },
    });
  });

  it('reads as «Diezmo anónimo» in the book, even with a concept of its own and when reversed', () => {
    const rows = ledger(funds, [
      saved(),
      saved({ id: 'a-2', concept: 'Sobre azul' }),
      saved({ id: 'a-3', type: 'REVERSAL', concept: 'Anulación: Diezmo anónimo', reversesId: 'a-1', reversedType: 'INCOME' }),
    ]).rows;

    expect(rows.map((row) => row.anonymous)).toEqual([true, true, true]);
    expect(rows.map(entryTitle)).toEqual(['Diezmo anónimo', 'Sobre azul · Diezmo anónimo', 'Anulación: Diezmo anónimo']);
  });

  it('leaves the title of the rest as it was', () => {
    expect(entryTitle({ concept: 'Diezmo', memberName: 'Rincón Ortega', anonymous: false })).toBe('Diezmo · Rincón Ortega');
    expect(entryTitle({ concept: 'Ofrenda', memberName: null, anonymous: false })).toBe('Ofrenda');
  });

  it('tells the day a movement was reversed, and nothing for the rest', () => {
    const rows = ledger(funds, [
      saved(),
      saved({ id: 'a-2', concept: 'Sobre azul' }),
      saved({ id: 'a-3', type: 'REVERSAL', date: '2026-12-09', concept: 'Anulación: Diezmo anónimo', reversesId: 'a-1', reversedType: 'INCOME' }),
    ]).rows;

    expect(rows.map((row) => [row.id, row.reversedOn ?? null])).toEqual([
      ['a-1', '2026-12-09'],
      ['a-2', null],
      ['a-3', null],
    ]);
  });
});
