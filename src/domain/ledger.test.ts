import { describe, expect, it } from 'vitest';
import type { Fund } from './funds';
import type { CatalogItem } from './catalog';
import {
  conceptForFund,
  entryInput,
  entryTitle,
  formProblems,
  incomeKind,
  ledger,
  ledgerByDay,
  planChannelTransfer,
  planEdit,
  planExpense,
  planFundTransfer,
  planIncome,
  planReversal,
  titheConcept,
  type Entry,
} from './ledger';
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
const offerings = fund('f-of', 'Ofrendas', { kind: 'OFFERINGS' });
const tithes = fund('f-di', 'Diezmos', { kind: 'TITHES' });
const building = fund('f-pt', 'Protemplo');
const closed = fund('f-cl', 'Fondo viejo', { active: false });
const funds = [titheOfTithes, tithes, offerings, building, closed];

const member = (id: string, name: string, extra: Partial<Member> = {}): Member => ({ id, name, type: 'FAMILY', active: true, ...extra });
const rincon = member('m-1', 'Rincón Ortega');
const retired = member('m-2', 'Galvis Mora', { active: false });
const members = [rincon, retired];

const valid = { date: '2026-12-06', concept: 'Ofrenda culto dominical', amount: '150.000', fundId: 'f-of', channel: 'CASH' };

describe('planIncome', () => {
  it('plans an income with its real date, the concept cleaned up and the exact amount', () => {
    expect(planIncome(funds, { ...valid, concept: '  Ofrenda   culto dominical ' })).toEqual({
      ok: true,
      entry: {
        type: 'INCOME',
        date: '2026-12-06',
        concept: 'Ofrenda culto dominical',
        amount: 15_000_000n,
        fundId: 'f-of',
        channel: 'CASH',
        toFundId: null,
        toChannel: null,
        memberId: null,
        ministryId: null,
        lineItemId: null,
        relatedParty: false,
      },
    });
  });

  it('takes a transfer as well as cash', () => {
    expect(planIncome(funds, { ...valid, channel: 'TRANSFER' })).toMatchObject({ ok: true, entry: { channel: 'TRANSFER' } });
  });

  it('takes a date of a fortnight already past (story 39)', () => {
    expect(planIncome(funds, { ...valid, date: '2026-01-31' })).toMatchObject({ ok: true, entry: { date: '2026-01-31' } });
  });

  it('rejects a missing or impossible date', () => {
    for (const date of ['', '2026-02-30', '06/12/2026', '2026-13-01']) {
      expect(planIncome(funds, { ...valid, date })).toEqual({ ok: false, errors: ['La fecha no es válida.'] });
    }
  });

  it('rejects a missing concept or one longer than 200 characters', () => {
    expect(planIncome(funds, { ...valid, fundId: 'f-pt', concept: '   ' })).toEqual({ ok: false, errors: ['Falta el concepto.'] });
    expect(planIncome(funds, { ...valid, concept: 'x'.repeat(201) })).toEqual({
      ok: false,
      errors: ['El concepto debe tener como máximo 200 caracteres.'],
    });
  });

  it('rejects an amount that is not whole pesos', () => {
    expect(planIncome(funds, { ...valid, amount: '150,5' })).toEqual({
      ok: false,
      errors: ['El monto debe ser en pesos enteros, como 150.000.'],
    });
  });

  it('rejects a fund that does not exist, such as one of another church', () => {
    expect(planIncome(funds, { ...valid, fundId: 'f-otra-iglesia' })).toEqual({
      ok: false,
      errors: ['El fondo no existe.'],
    });
  });

  it('rejects an inactive fund', () => {
    expect(planIncome(funds, { ...valid, fundId: 'f-cl' })).toEqual({
      ok: false,
      errors: ['El fondo «Fondo viejo» está inactivo: actívelo o elija otro.'],
    });
  });

  it('rejects a channel other than cash or transfer', () => {
    expect(planIncome(funds, { ...valid, channel: 'CHEQUE' })).toEqual({
      ok: false,
      errors: ['Elija el medio: efectivo o transferencia.'],
    });
  });

  it('reports every problem at once', () => {
    expect(planIncome(funds, { date: '', concept: '', amount: '', fundId: '', channel: '' })).toEqual({
      ok: false,
      errors: [
        'La fecha no es válida.',
        'Falta el concepto.',
        'Falta el monto.',
        'Elija el fondo.',
        'Elija el medio: efectivo o transferencia.',
      ],
    });
  });
});

let order = 0;
const income = (date: string, amount: bigint, fundId: string, channel: Entry['channel'], concept = 'Ingreso', memberId: string | null = null): Entry => ({
  id: `e-${++order}`,
  type: 'INCOME',
  date,
  concept,
  amount,
  fundId,
  channel,
  toFundId: null,
  toChannel: null,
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
  channel: Entry['channel'],
  extra: Partial<Entry> = {},
): Entry => ({
  ...income(date, amount, fundId, channel, 'Gasto'),
  type: 'EXPENSE',
  ministryId: 'm-adm',
  ...extra,
});

describe('ledger', () => {
  it('is empty, with every active fund and both channels at zero, before the first entry', () => {
    expect(ledger(funds, [])).toEqual({
      rows: [],
      byFund: [
        { fundId: 'f-dd', name: 'Diezmo de diezmos', balance: 0n },
        { fundId: 'f-di', name: 'Diezmos', balance: 0n },
        { fundId: 'f-of', name: 'Ofrendas', balance: 0n },
        { fundId: 'f-pt', name: 'Protemplo', balance: 0n },
      ],
      byChannel: [
        { channel: 'CASH', balance: 0n },
        { channel: 'TRANSFER', balance: 0n },
      ],
      total: 0n,
      relatedParty: { rows: [], total: 0n },
    });
  });

  it('adds each income to its fund and its channel', () => {
    const entries = [
      income('2026-12-06', 15_000_000n, 'f-of', 'CASH'),
      income('2026-12-07', 8_000_000n, 'f-of', 'TRANSFER'),
      income('2026-12-07', 20_000_000n, 'f-pt', 'TRANSFER'),
      income('2026-12-08', 5_000_050n, 'f-pt', 'CASH'),
    ];

    const { byFund, byChannel, total } = ledger(funds, entries);

    expect(byFund).toEqual([
      { fundId: 'f-dd', name: 'Diezmo de diezmos', balance: 0n },
      { fundId: 'f-di', name: 'Diezmos', balance: 0n },
      { fundId: 'f-of', name: 'Ofrendas', balance: 23_000_000n },
      { fundId: 'f-pt', name: 'Protemplo', balance: 25_000_050n },
    ]);
    expect(byChannel).toEqual([
      { channel: 'CASH', balance: 20_000_050n },
      { channel: 'TRANSFER', balance: 28_000_000n },
    ]);
    expect(total).toBe(48_000_050n);
  });

  it('lists the entries by real date, then in the order they were recorded, with the running balance', () => {
    const late = income('2026-12-07', 8_000_000n, 'f-of', 'TRANSFER', 'Transferencia ofrenda');
    const first = income('2026-12-07', 1_000_000n, 'f-pt', 'CASH', 'Ofrenda protemplo');
    const forgotten = income('2026-11-29', 15_000_000n, 'f-of', 'CASH', 'Ofrenda olvidada');

    expect(ledger(funds, [late, first, forgotten]).rows).toEqual([
      {
        id: forgotten.id,
        type: 'INCOME',
        transfer: null,
        amount: 15_000_000n,
        date: '2026-11-29',
        concept: 'Ofrenda olvidada',
        fundId: 'f-of',
        fundName: 'Ofrendas',
        toFundId: null,
        channel: 'CASH',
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
        fundId: 'f-of',
        fundName: 'Ofrendas',
        toFundId: null,
        channel: 'TRANSFER',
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
        channel: 'CASH',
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

  it('keeps showing an inactive fund while it holds money', () => {
    const { byFund, rows } = ledger(funds, [income('2026-12-01', 300_000n, 'f-cl', 'CASH')]);

    expect(byFund).toContainEqual({ fundId: 'f-cl', name: 'Fondo viejo', balance: 300_000n });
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
const catalogs = { funds, ministries, lineItems };

const validExpense = {
  date: '2026-12-08',
  concept: 'Pago del aseo del templo',
  amount: '120.000',
  fundId: 'f-of',
  channel: 'CASH',
  ministryId: 'm-adm',
  lineItemId: 'r-aseo',
  relatedParty: false,
};

describe('planExpense', () => {
  it('plans an expense with its fund, ministry, channel and line item', () => {
    expect(planExpense(catalogs, { ...validExpense, concept: '  Pago   del aseo del templo ' })).toEqual({
      ok: true,
      entry: {
        type: 'EXPENSE',
        date: '2026-12-08',
        concept: 'Pago del aseo del templo',
        amount: 12_000_000n,
        fundId: 'f-of',
        channel: 'CASH',
        toFundId: null,
        toChannel: null,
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

  it('applies the same rules as an income to date, concept, amount, fund and channel', () => {
    expect(planExpense(catalogs, { ...validExpense, date: '2026-02-30', amount: '12,5', fundId: 'f-cl', channel: 'CHEQUE', concept: '' })).toEqual({
      ok: false,
      errors: [
        'La fecha no es válida.',
        'Falta el concepto.',
        'El monto debe ser en pesos enteros, como 150.000.',
        'El fondo «Fondo viejo» está inactivo: actívelo o elija otro.',
        'Elija el medio: efectivo o transferencia.',
      ],
    });
  });

  it('reports every problem at once, ministry included', () => {
    expect(
      planExpense(catalogs, { date: '', concept: '', amount: '', fundId: '', channel: '', ministryId: '', lineItemId: '', relatedParty: false }),
    ).toEqual({
      ok: false,
      errors: [
        'La fecha no es válida.',
        'Falta el concepto.',
        'Falta el monto.',
        'Elija el fondo.',
        'Elija el medio: efectivo o transferencia.',
        'Elija el ministerio.',
      ],
    });
  });
});

describe('ledger with expenses', () => {
  it('subtracts each expense from its fund and its channel', () => {
    const entries = [
      income('2026-12-06', 15_000_000n, 'f-of', 'CASH'),
      income('2026-12-06', 8_000_000n, 'f-of', 'TRANSFER'),
      expense('2026-12-08', 12_000_000n, 'f-of', 'CASH'),
      expense('2026-12-09', 1_000_050n, 'f-of', 'TRANSFER'),
    ];

    const { byFund, byChannel, total } = ledger(funds, entries, { ministries, lineItems });

    expect(byFund).toContainEqual({ fundId: 'f-of', name: 'Ofrendas', balance: 9_999_950n });
    expect(byChannel).toEqual([
      { channel: 'CASH', balance: 3_000_000n },
      { channel: 'TRANSFER', balance: 6_999_950n },
    ]);
    expect(total).toBe(9_999_950n);
  });

  it('shows an expense in the expense column with its ministry and line item, and lowers the running balance', () => {
    const rows = ledger(
      funds,
      [
        income('2026-12-06', 15_000_000n, 'f-of', 'CASH'),
        expense('2026-12-08', 12_000_000n, 'f-of', 'CASH', { lineItemId: 'r-aseo', ministryId: 'm-inf' }),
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

  it('lets a fund go below zero: balances never block', () => {
    const { byFund } = ledger(funds, [expense('2026-12-08', 500_000n, 'f-pt', 'CASH')], { ministries, lineItems });

    expect(byFund).toContainEqual({ fundId: 'f-pt', name: 'Protemplo', balance: -500_000n });
  });

  it('lists apart the payments to related parties, with their total', () => {
    const paid = expense('2026-12-08', 2_000_000n, 'f-of', 'CASH', { relatedParty: true });
    const other = expense('2026-12-09', 700_000n, 'f-of', 'CASH');
    const second = expense('2026-12-10', 300_000n, 'f-of', 'TRANSFER', { relatedParty: true });

    const { relatedParty, rows } = ledger(funds, [paid, other, second], { ministries, lineItems });

    expect(rows).toHaveLength(3);
    expect(relatedParty.rows.map((row) => row.id)).toEqual([paid.id, second.id]);
    expect(relatedParty.total).toBe(2_300_000n);
  });
});

describe('the rule of tithe and offering (story 23 and 24)', () => {
  const tithe = { ...valid, fundId: 'f-di', concept: '', memberId: 'm-1' };

  it('tells a tithe from an offering by the kind of its fund, not by its name', () => {
    expect(incomeKind(tithes)).toBe('TITHE');
    expect(incomeKind(offerings)).toBe('OFFERING');
    expect(incomeKind(building)).toBe('OTHER');
    expect(incomeKind(titheOfTithes)).toBe('OTHER');
    expect(incomeKind(fund('f-x', 'Diezmos', { kind: 'REGULAR' }))).toBe('OTHER');
  });

  it('plans a tithe with the member who gave it and the concept "Diezmo" when none is typed', () => {
    expect(planIncome(funds, tithe, members)).toEqual({
      ok: true,
      entry: {
        type: 'INCOME',
        date: '2026-12-06',
        concept: 'Diezmo',
        amount: 15_000_000n,
        fundId: 'f-di',
        channel: 'CASH',
        toFundId: null,
        toChannel: null,
        memberId: 'm-1',
        ministryId: null,
        lineItemId: null,
        relatedParty: false,
      },
    });
  });

  it('keeps the concept typed for a tithe', () => {
    expect(planIncome(funds, { ...tithe, concept: 'Diezmo de diciembre' }, members)).toMatchObject({
      ok: true,
      entry: { concept: 'Diezmo de diciembre' },
    });
  });

  it('plans an offering without a member and the concept "Ofrenda" when none is typed', () => {
    expect(planIncome(funds, { ...valid, concept: '' }, members)).toMatchObject({
      ok: true,
      entry: { concept: 'Ofrenda', fundId: 'f-of', memberId: null },
    });
  });

  it('rejects a tithe with neither a member nor the anonymous mark', () => {
    const message = 'Elija el miembro o marque Anónimo.';
    expect(planIncome(funds, { ...tithe, memberId: '' }, members)).toEqual({ ok: false, errors: [message] });
    expect(planIncome(funds, { ...tithe, memberId: undefined }, members)).toEqual({ ok: false, errors: [message] });
  });

  it('rejects a member that is not in the church, such as one of another church', () => {
    expect(planIncome(funds, { ...tithe, memberId: 'm-otra-iglesia' }, members)).toEqual({
      ok: false,
      errors: ['El miembro no existe.'],
    });
  });

  it('rejects a deactivated member for a new tithe', () => {
    expect(planIncome(funds, { ...tithe, memberId: 'm-2' }, members)).toEqual({
      ok: false,
      errors: ['El miembro «Galvis Mora» está inactivo: actívelo o elija otro.'],
    });
  });

  it('rejects a member on an offering: the offering is not identified', () => {
    expect(planIncome(funds, { ...valid, memberId: 'm-1' }, members)).toEqual({
      ok: false,
      errors: ['La ofrenda no se identifica con un miembro: déjela sin miembro.'],
    });
  });

  it('rejects a member on any other fund, which does not take one', () => {
    expect(planIncome(funds, { ...valid, fundId: 'f-pt', memberId: 'm-1' }, members)).toEqual({
      ok: false,
      errors: ['Solo el diezmo lleva miembro.'],
    });
  });

  it('still asks for the concept on a fund that is neither tithes nor offerings', () => {
    expect(planIncome(funds, { ...valid, fundId: 'f-pt', concept: '' }, members)).toEqual({
      ok: false,
      errors: ['Falta el concepto.'],
    });
  });
});

describe('the ledger with members', () => {
  it('shows the member of a tithe next to its entry, and none on an offering', () => {
    const tithe = income('2026-12-06', 10_000_000n, 'f-di', 'TRANSFER', 'Diezmo', 'm-1');
    const offering = income('2026-12-06', 5_000_000n, 'f-of', 'CASH', 'Ofrenda');

    const { rows } = ledger(funds, [tithe, offering], { members });

    expect(rows[0]).toMatchObject({ concept: 'Diezmo', memberId: 'm-1', memberName: 'Rincón Ortega' });
    expect(rows[1]).toMatchObject({ concept: 'Ofrenda', memberId: null, memberName: null });
  });

  it('keeps showing a deactivated member on the tithes they gave', () => {
    const tithe = income('2026-12-06', 10_000_000n, 'f-di', 'CASH', 'Diezmo', 'm-2');
    expect(ledger(funds, [tithe], { members }).rows[0]).toMatchObject({ memberName: 'Galvis Mora' });
  });
});

const validFundTransfer = {
  date: '2026-12-09',
  concept: 'Traslado a protemplo',
  amount: '100.000',
  fromFundId: 'f-of',
  toFundId: 'f-pt',
  channel: 'CASH',
};

describe('planFundTransfer', () => {
  it('plans one entry with the fund of origin and the fund of destination', () => {
    expect(planFundTransfer(funds, { ...validFundTransfer, concept: '  Traslado   a protemplo ' })).toEqual({
      ok: true,
      entry: {
        type: 'FUND_TRANSFER',
        date: '2026-12-09',
        concept: 'Traslado a protemplo',
        amount: 10_000_000n,
        fundId: 'f-of',
        toFundId: 'f-pt',
        channel: 'CASH',
        toChannel: null,
        memberId: null,
        ministryId: null,
        lineItemId: null,
        relatedParty: false,
      },
    });
  });

  it('rejects a transfer from a fund to itself', () => {
    expect(planFundTransfer(funds, { ...validFundTransfer, toFundId: 'f-of' })).toEqual({
      ok: false,
      errors: ['El fondo de origen y el de destino deben ser distintos.'],
    });
  });

  it('rejects a missing, unknown or inactive fund on either side', () => {
    expect(planFundTransfer(funds, { ...validFundTransfer, fromFundId: '', toFundId: '' })).toEqual({
      ok: false,
      errors: ['Elija el fondo de origen.', 'Elija el fondo de destino.'],
    });
    expect(planFundTransfer(funds, { ...validFundTransfer, fromFundId: 'f-otra-iglesia' })).toEqual({
      ok: false,
      errors: ['El fondo de origen no existe.'],
    });
    expect(planFundTransfer(funds, { ...validFundTransfer, toFundId: 'f-cl' })).toEqual({
      ok: false,
      errors: ['El fondo «Fondo viejo» está inactivo: actívelo o elija otro.'],
    });
  });

  it('applies the rules every movement shares and reports every problem at once', () => {
    expect(planFundTransfer(funds, { date: '2026-02-30', concept: '', amount: '12,5', fromFundId: 'f-of', toFundId: 'f-pt', channel: '' })).toEqual({
      ok: false,
      errors: ['La fecha no es válida.', 'Falta el concepto.', 'El monto debe ser en pesos enteros, como 150.000.', 'Elija el medio: efectivo o transferencia.'],
    });
  });

  it('does not refuse a transfer that leaves the fund below zero: warnings never block', () => {
    expect(planFundTransfer(funds, { ...validFundTransfer, amount: '999.999.999' })).toMatchObject({ ok: true });
  });
});

const validChannelTransfer = {
  date: '2026-12-09',
  concept: 'Consignación del efectivo',
  amount: '300.000',
  fundId: 'f-of',
  fromChannel: 'CASH',
  toChannel: 'TRANSFER',
};

describe('planChannelTransfer', () => {
  it('plans one entry with the channel of origin and the channel of destination, in one fund', () => {
    expect(planChannelTransfer(funds, validChannelTransfer)).toEqual({
      ok: true,
      entry: {
        type: 'CHANNEL_TRANSFER',
        date: '2026-12-09',
        concept: 'Consignación del efectivo',
        amount: 30_000_000n,
        fundId: 'f-of',
        toFundId: null,
        channel: 'CASH',
        toChannel: 'TRANSFER',
        memberId: null,
        ministryId: null,
        lineItemId: null,
        relatedParty: false,
      },
    });
  });

  it('rejects a transfer from a channel to itself', () => {
    expect(planChannelTransfer(funds, { ...validChannelTransfer, toChannel: 'CASH' })).toEqual({
      ok: false,
      errors: ['El medio de origen y el de destino deben ser distintos.'],
    });
  });

  it('rejects a missing or unknown channel and a missing, unknown or inactive fund', () => {
    expect(planChannelTransfer(funds, { ...validChannelTransfer, fromChannel: '', toChannel: 'CHEQUE' })).toEqual({
      ok: false,
      errors: ['Elija el medio de origen.', 'El medio de destino no existe.'],
    });
    expect(planChannelTransfer(funds, { ...validChannelTransfer, fundId: '' })).toEqual({ ok: false, errors: ['Elija el fondo.'] });
    expect(planChannelTransfer(funds, { ...validChannelTransfer, fundId: 'f-cl' })).toEqual({
      ok: false,
      errors: ['El fondo «Fondo viejo» está inactivo: actívelo o elija otro.'],
    });
  });
});

const fundTransfer = (date: string, amount: bigint, fundId: string, toFundId: string, channel: Entry['channel'] = 'CASH'): Entry => ({
  ...income(date, amount, fundId, channel, 'Traslado entre fondos'),
  type: 'FUND_TRANSFER',
  toFundId,
});

const channelTransfer = (date: string, amount: bigint, fundId: string, channel: Entry['channel'], toChannel: Entry['channel']): Entry => ({
  ...income(date, amount, fundId, channel, 'Traslado entre medios'),
  type: 'CHANNEL_TRANSFER',
  toChannel,
});

describe('ledger with transfers', () => {
  const base = [income('2026-12-06', 50_000_000n, 'f-of', 'CASH'), income('2026-12-06', 10_000_000n, 'f-pt', 'TRANSFER')];

  it('moves money between two funds: their balances change and the total and the channels do not', () => {
    const before = ledger(funds, base);
    const after = ledger(funds, [...base, fundTransfer('2026-12-09', 12_000_050n, 'f-of', 'f-pt', 'CASH')]);

    expect(after.byFund).toContainEqual({ fundId: 'f-of', name: 'Ofrendas', balance: 37_999_950n });
    expect(after.byFund).toContainEqual({ fundId: 'f-pt', name: 'Protemplo', balance: 22_000_050n });
    expect(after.total).toBe(before.total);
    expect(after.byChannel).toEqual(before.byChannel);
  });

  it('moves money between two channels: their balances change and the fund and the total do not', () => {
    const before = ledger(funds, base);
    const after = ledger(funds, [...base, channelTransfer('2026-12-09', 30_000_000n, 'f-of', 'CASH', 'TRANSFER')]);

    expect(after.byChannel).toEqual([
      { channel: 'CASH', balance: 20_000_000n },
      { channel: 'TRANSFER', balance: 40_000_000n },
    ]);
    expect(after.byFund).toEqual(before.byFund);
    expect(after.total).toBe(before.total);
  });

  it('shows a transfer as one row with no income or expense and the origin and destination', () => {
    const { rows } = ledger(funds, [...base, fundTransfer('2026-12-09', 12_000_000n, 'f-of', 'f-pt'), channelTransfer('2026-12-10', 1_000_000n, 'f-pt', 'TRANSFER', 'CASH')]);

    expect(rows).toHaveLength(4);
    expect(rows[2]).toMatchObject({
      type: 'FUND_TRANSFER',
      amount: 12_000_000n,
      income: null,
      expense: null,
      balance: 60_000_000n,
      fundName: 'Ofrendas',
      transfer: { toFundName: 'Protemplo', toChannel: null },
    });
    expect(rows[3]).toMatchObject({
      type: 'CHANNEL_TRANSFER',
      amount: 1_000_000n,
      income: null,
      expense: null,
      channel: 'TRANSFER',
      transfer: { toFundName: null, toChannel: 'CASH' },
    });
    expect(rows[0].transfer).toBeNull();
    // The amount is on the row, positive, without being counted as income or expense.
    expect(rows[0]).toMatchObject({ amount: 50_000_000n, income: 50_000_000n });
  });

  it('lets a fund or a channel go below zero: balances never block', () => {
    const { byFund, byChannel } = ledger(funds, [fundTransfer('2026-12-09', 5_000_000n, 'f-of', 'f-pt', 'CASH')]);

    expect(byFund).toContainEqual({ fundId: 'f-of', name: 'Ofrendas', balance: -5_000_000n });
    expect(byChannel).toEqual([
      { channel: 'CASH', balance: 0n },
      { channel: 'TRANSFER', balance: 0n },
    ]);
  });

  it('keeps an inactive fund that holds money after a transfer into it', () => {
    const { byFund } = ledger(funds, [fundTransfer('2026-12-09', 5_000_000n, 'f-of', 'f-cl')]);

    expect(byFund).toContainEqual({ fundId: 'f-cl', name: 'Fondo viejo', balance: 5_000_000n });
  });
});

describe('editing a pending entry (story 35)', () => {
  const catalogs = {
    funds,
    members,
    ministries: [{ id: 'mi-1', name: 'Damas', active: true, protected: false }, { id: 'mi-2', name: 'Caballeros', active: false, protected: false }],
    lineItems: [{ id: 'ru-1', name: 'Papelería', active: true, protected: false }],
  };
  const recordedAt = new Date('2026-12-06T15:00:00Z');
  const income: Entry = {
    id: 'e-1', type: 'INCOME', date: '2026-12-06', concept: 'Ofrenda culto dominical', amount: 15_000_000n,
    fundId: 'f-of', channel: 'CASH', toFundId: null, toChannel: null, memberId: null, ministryId: null, lineItemId: null, relatedParty: false, recordedAt,
  };
  const expense: Entry = {
    ...income, id: 'e-2', type: 'EXPENSE', concept: 'Resmas', amount: 4_500_000n, fundId: 'f-pt',
    ministryId: 'mi-1', lineItemId: 'ru-1', relatedParty: true,
  };
  const tithe: Entry = { ...income, id: 'e-3', concept: 'Diezmo', fundId: 'f-di', memberId: 'm-1' };

  it('turns an entry into the form values, so the form starts with what is saved', () => {
    expect(entryInput(income)).toEqual({
      date: '2026-12-06', concept: 'Ofrenda culto dominical', amount: '150.000', fundId: 'f-of', channel: 'CASH',
      memberId: '', ministryId: '', lineItemId: '', relatedParty: false,
    });
    expect(entryInput(expense)).toMatchObject({ amount: '45.000', ministryId: 'mi-1', lineItemId: 'ru-1', relatedParty: true });
    expect(entryInput(tithe)).toMatchObject({ memberId: 'm-1' });
  });

  it('plans the edited income with the same rules as a new one and keeps its type', () => {
    expect(planEdit(catalogs, income, { ...entryInput(income), amount: '200.000', channel: 'TRANSFER', concept: ' Ofrenda   corregida ' })).toEqual({
      ok: true,
      entry: {
        type: 'INCOME', date: '2026-12-06', concept: 'Ofrenda corregida', amount: 20_000_000n, fundId: 'f-of',
        channel: 'TRANSFER', toFundId: null, toChannel: null, memberId: null, ministryId: null, lineItemId: null, relatedParty: false,
      },
    });
  });

  it('plans the edited expense with its ministry, line item and related-party mark', () => {
    expect(planEdit(catalogs, expense, { ...entryInput(expense), lineItemId: '', relatedParty: false, ministryId: 'mi-1' })).toMatchObject({
      ok: true,
      entry: { type: 'EXPENSE', ministryId: 'mi-1', lineItemId: null, relatedParty: false, memberId: null },
    });
  });

  it('keeps asking a tithe for its member and an offering for none', () => {
    expect(planEdit(catalogs, tithe, { ...entryInput(tithe), memberId: '' })).toMatchObject({ ok: false });
    expect(planEdit(catalogs, income, { ...entryInput(income), memberId: 'm-1' })).toMatchObject({ ok: false });
  });

  it('reports every problem at once, as a new entry does', () => {
    expect(planEdit(catalogs, expense, { ...entryInput(expense), amount: '1,5', ministryId: 'mi-2', concept: '' })).toEqual({
      ok: false,
      errors: ['Falta el concepto.', 'El monto debe ser en pesos enteros, como 150.000.', 'El ministerio «Caballeros» está inactivo: actívelo o elija otro.'],
    });
  });

  it('keeps what the entry already has even if it was deactivated since: only a new choice must be active', () => {
    const old: Entry = { ...expense, fundId: 'f-cl', ministryId: 'mi-2' };
    expect(planEdit(catalogs, old, { ...entryInput(old), amount: '50.000' })).toMatchObject({ ok: true, entry: { fundId: 'f-cl', ministryId: 'mi-2' } });
    const retiredTithe: Entry = { ...tithe, memberId: 'm-2' };
    expect(planEdit(catalogs, retiredTithe, { ...entryInput(retiredTithe), concept: 'Diezmo corregido' })).toMatchObject({ ok: true, entry: { memberId: 'm-2' } });
    // Choosing it anew is still refused.
    expect(planEdit(catalogs, expense, { ...entryInput(expense), ministryId: 'mi-2' })).toMatchObject({ ok: false });
    expect(planEdit(catalogs, tithe, { ...entryInput(tithe), memberId: 'm-2' })).toMatchObject({ ok: false });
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
    const older = income('2026-12-06', 1_000_000n, 'f-of', 'CASH', 'Ofrenda del 6');
    const morning = income('2026-12-07', 2_000_000n, 'f-of', 'CASH', 'Ofrenda de la mañana');
    const evening = income('2026-12-07', 3_000_000n, 'f-of', 'TRANSFER', 'Ofrenda de la noche');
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

describe('conceptForFund: the concept fills itself in for a tithe or an offering (ALF-29)', () => {
  it('writes "Diezmo" or "Ofrenda" in an empty concept', () => {
    expect(conceptForFund('', null, tithes)).toBe('Diezmo');
    expect(conceptForFund('  ', null, offerings)).toBe('Ofrenda');
  });

  it('changes the concept it wrote itself when the fund changes', () => {
    expect(conceptForFund('Diezmo', tithes, offerings)).toBe('Ofrenda');
    expect(conceptForFund('Ofrenda', offerings, building)).toBe('');
  });

  it('keeps a concept the treasurer typed or changed', () => {
    expect(conceptForFund('Diezmo de diciembre', tithes, offerings)).toBe('Diezmo de diciembre');
    expect(conceptForFund('Venta de empanadas', null, offerings)).toBe('Venta de empanadas');
    expect(conceptForFund('Venta de empanadas', building, tithes)).toBe('Venta de empanadas');
  });

  it('leaves an empty concept empty for a fund that is neither tithes nor offerings', () => {
    expect(conceptForFund('', null, building)).toBe('');
  });
});

describe('formProblems: what the form marks in red before saving (ALF-29)', () => {
  const blank = { date: '2026-12-06', concept: '', amount: '', fundId: '', channel: 'CASH', memberId: '', ministryId: '', lineItemId: '', relatedParty: false };

  it('marks every missing field of an income at once, with the words of the Design', () => {
    expect(formProblems('INCOME', blank, funds)).toEqual({
      amount: 'Escriba un monto mayor que cero.',
      fund: 'Elija el fondo.',
      concept: 'Escriba el concepto.',
    });
  });

  it('asks a tithe for its member and not for the concept, which fills itself in', () => {
    expect(formProblems('INCOME', { ...blank, amount: '350.000', fundId: 'f-di' }, funds)).toEqual({
      member: 'Elija el miembro o marque Anónimo.',
    });
    expect(formProblems('INCOME', { ...blank, amount: '350.000', fundId: 'f-di', memberId: 'm-1' }, funds)).toEqual({});
  });

  it('asks an offering for nothing more: it carries no member and its concept fills itself in', () => {
    expect(formProblems('INCOME', { ...blank, amount: '90.000', fundId: 'f-of' }, funds)).toEqual({});
  });

  it('asks an expense for its ministry and its concept, even on the fund of tithes', () => {
    expect(formProblems('EXPENSE', { ...blank, amount: '0', fundId: 'f-di' }, funds)).toEqual({
      amount: 'Escriba un monto mayor que cero.',
      ministry: 'Elija el ministerio que gasta.',
      concept: 'Escriba el concepto.',
    });
  });

  it('asks for the channel when none is chosen', () => {
    expect(formProblems('INCOME', { ...blank, amount: '1.000', fundId: 'f-of', channel: '' }, funds)).toEqual({
      channel: 'Elija el medio: efectivo o transferencia.',
    });
  });

  it('says how much is too much', () => {
    expect(formProblems('INCOME', { ...blank, amount: '9.999.999.999.999', fundId: 'f-of' }, funds).amount).toMatch(/^El monto no puede pasar de/);
  });
});

describe('the anonymous tithe (spec 113, stories 27 to 33)', () => {
  const anonymous = { ...valid, fundId: 'f-di', concept: '', memberId: '', anonymous: true };
  const saved = (extra: Partial<Entry> = {}): Entry => ({
    id: 'a-1', type: 'INCOME', date: '2026-12-06', concept: 'Diezmo anónimo', amount: 15_000_000n, fundId: 'f-di',
    channel: 'CASH', toFundId: null, toChannel: null, memberId: null, anonymous: true, ministryId: null,
    lineItemId: null, relatedParty: false, recordedAt: new Date('2026-12-06T15:00:00Z'), ...extra,
  });
  const catalogs = { funds, members, ministries: [], lineItems: [] };

  it('is an income of the tithes fund without a member, in cash or by transfer', () => {
    for (const channel of ['CASH', 'TRANSFER']) {
      expect(planIncome(funds, { ...anonymous, channel }, members)).toMatchObject({
        ok: true,
        entry: { concept: 'Diezmo anónimo', fundId: 'f-di', channel, memberId: null, anonymous: true },
      });
    }
  });

  it('does not carry a member: marked and with one, it is refused', () => {
    expect(planIncome(funds, { ...anonymous, memberId: 'm-1' }, members)).toEqual({
      ok: false,
      errors: ['Un diezmo anónimo no lleva miembro.'],
    });
  });

  it('is only a tithe: no other fund takes the mark', () => {
    for (const fundId of ['f-of', 'f-pt']) {
      expect(planIncome(funds, { ...anonymous, fundId, concept: 'Sobre' }, members)).toEqual({
        ok: false,
        errors: ['Solo un diezmo puede ser anónimo.'],
      });
    }
  });

  it('writes its concept itself, and keeps one the treasurer typed', () => {
    expect(titheConcept('', true)).toBe('Diezmo anónimo');
    expect(titheConcept('Diezmo', true)).toBe('Diezmo anónimo');
    expect(titheConcept('Diezmo anónimo', false)).toBe('Diezmo');
    expect(titheConcept('Sobre azul', true)).toBe('Sobre azul');
    expect(conceptForFund('Diezmo anónimo', tithes, offerings)).toBe('Ofrenda');
    expect(planIncome(funds, { ...anonymous, concept: 'Diezmo' }, members)).toMatchObject({
      entry: { concept: 'Diezmo anónimo' },
    });
  });

  it('is told apart from one that is only missing its member on the form', () => {
    const blank = { date: '2026-12-06', concept: '', amount: '1.000', fundId: 'f-di', channel: 'CASH', memberId: '', ministryId: '', lineItemId: '', relatedParty: false };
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
      entry: { memberId: null, anonymous: true, concept: 'Anulación: Diezmo anónimo' },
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
});
