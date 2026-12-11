import { describe, expect, it } from 'vitest';
import type { Fund } from './funds';
import { ledger, type Entry } from './ledger';
import type { Member } from './members';
import { isEarlierDated, laterReversals, minutesSheet, minutesTotals, type MinutesBlockKind, type MinutesClosing, type MinutesRow } from './minutes';
import { countedCashCheck } from './count';
import { closingDifferences } from './reconciliation';

const fund = (id: string, name: string, extra: Partial<Fund> = {}): Fund => ({
  id,
  name,
  kind: 'REGULAR',
  active: true,
  restricted: false,
  ...extra,
});
const funds = [
  fund('tithes', 'Diezmos'),
  fund('offerings', 'Ofrendas'),
  fund('building', 'Protemplo'),
  fund('unused', 'Sin uso'),
];

let sequence = 0;
const entry = (extra: Partial<Entry> = {}): Entry => ({
  id: `e-${++sequence}`,
  type: 'INCOME',
  date: '2026-11-28',
  concept: 'Movimiento de prueba',
  amount: 10_000_000n,
  fundId: 'offerings',
  accountId: 'a-ef',
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date('2026-11-28T15:00:00Z'),
  reconciliationId: 'now',
  ...extra,
});

describe('isEarlierDated: what came in late (story 56)', () => {
  it('marks a date of a fortnight before the one of the reconciliation', () => {
    // Quincena del 30 de noviembre: from the 15th back is an earlier one.
    expect(isEarlierDated('2026-11-15', '2026-11-30')).toBe(true);
    expect(isEarlierDated('2026-10-02', '2026-11-30')).toBe(true);
    expect(isEarlierDated('2026-11-16', '2026-11-30')).toBe(false);
    // What came after the fortnight and before the meeting is not late.
    expect(isEarlierDated('2026-12-04', '2026-11-30')).toBe(false);
  });

  it('for the quincena of a 15th, marks from the end of the month before back', () => {
    expect(isEarlierDated('2026-10-31', '2026-11-15')).toBe(true);
    expect(isEarlierDated('2026-11-01', '2026-11-15')).toBe(false);
    expect(isEarlierDated('2026-12-31', '2027-01-15')).toBe(true);
  });
});

const accounts = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH' as const, active: true },
  { id: 'a-nt', name: 'Nequi del tesorero', kind: 'REGULAR' as const, active: true },
  { id: 'a-np', name: 'Nequi del pastor', kind: 'REGULAR' as const, active: true },
  { id: 'a-later', name: 'Cuenta creada después', kind: 'REGULAR' as const, active: true },
];
const inNequi = { accountId: 'a-nt' };

describe('minutesTotals: the totals by fund and by account of the minutes (story 55, spec 155)', () => {
  const before = entry({ amount: 50_000_000n, reconciliationId: 'before' });
  const tithe = entry({ fundId: 'tithes', amount: 100_000_000n, ...inNequi });
  const offering = entry({ amount: 20_000_000n });
  const expense = entry({ type: 'EXPENSE', amount: 5_000_000n });
  const toBuilding = entry({ type: 'FUND_TRANSFER', amount: 10_000_000n, toFundId: 'building' });
  const deposit = entry({ type: 'ACCOUNT_TRANSFER', amount: 30_000_000n, toAccountId: 'a-nt' });
  const toPastor = entry({ type: 'ACCOUNT_TRANSFER', amount: 40_000_000n, ...inNequi, toAccountId: 'a-np' });
  const taken = [tithe, offering, expense, toBuilding, deposit, toPastor];
  const totals = minutesTotals(funds, taken, [before, ...taken], accounts);

  it('adds up, by fund, what the reconciliation took and the balance it left', () => {
    expect(totals.byFund).toEqual([
      { id: 'tithes', name: 'Diezmos', income: 100_000_000n, expense: 0n, transfers: 0n, balance: 100_000_000n },
      {
        id: 'offerings',
        name: 'Ofrendas',
        income: 20_000_000n,
        expense: 5_000_000n,
        transfers: -10_000_000n,
        // The 50 of the meeting before are still there.
        balance: 55_000_000n,
      },
      { id: 'building', name: 'Protemplo', income: 0n, expense: 0n, transfers: 10_000_000n, balance: 10_000_000n },
    ]);
  });

  it('adds up by account, where a transfer moves money from one to another', () => {
    expect(totals.byAccount).toEqual([
      { id: 'a-ef', name: 'Efectivo', income: 20_000_000n, expense: 5_000_000n, transfers: -30_000_000n, balance: 35_000_000n },
      { id: 'a-nt', name: 'Nequi del tesorero', income: 100_000_000n, expense: 0n, transfers: -10_000_000n, balance: 90_000_000n },
      { id: 'a-np', name: 'Nequi del pastor', income: 0n, expense: 0n, transfers: 40_000_000n, balance: 40_000_000n },
    ]);
  });

  it('adds up by account only the fund compared, when the reconciliation compares only the General (issue 173)', () => {
    const general = minutesTotals(funds, taken, [before, ...taken], accounts, 'offerings');

    expect(general.byAccount).toEqual([
      // The transfer to Protemplo takes the money out of the accounts of the fund.
      { id: 'a-ef', name: 'Efectivo', income: 20_000_000n, expense: 5_000_000n, transfers: -40_000_000n, balance: 25_000_000n },
      { id: 'a-nt', name: 'Nequi del tesorero', income: 0n, expense: 0n, transfers: -10_000_000n, balance: -10_000_000n },
      { id: 'a-np', name: 'Nequi del pastor', income: 0n, expense: 0n, transfers: 40_000_000n, balance: 40_000_000n },
    ]);
    // The funds and the whole stay as they were.
    expect(general.byFund).toEqual(totals.byFund);
    expect(general.total).toEqual(totals.total);
  });

  it('keeps Efectivo and the first digital account even with nothing in them', () => {
    expect(minutesTotals(funds, [], [], accounts).byAccount.map((line) => [line.name, line.balance])).toEqual([
      ['Efectivo', 0n],
      ['Nequi del tesorero', 0n],
    ]);
  });

  it('adds up the whole: a transfer is neither income nor expense', () => {
    expect(totals.total).toEqual({ income: 120_000_000n, expense: 5_000_000n, balance: 165_000_000n });
  });

  it('a reversal takes back from the column of its original', () => {
    const undone = [
      entry({ type: 'REVERSAL', reversedType: 'INCOME', amount: 20_000_000n }),
      entry({ type: 'REVERSAL', reversedType: 'EXPENSE', amount: 5_000_000n }),
      entry({ type: 'REVERSAL', reversedType: 'FUND_TRANSFER', amount: 10_000_000n, toFundId: 'building' }),
    ];
    const { byFund, total } = minutesTotals(funds, undone, [...taken, ...undone], accounts);

    expect(byFund.find((line) => line.id === 'offerings')).toMatchObject({
      income: -20_000_000n,
      expense: -5_000_000n,
      transfers: 10_000_000n,
    });
    expect(byFund.find((line) => line.id === 'building')).toMatchObject({ transfers: -10_000_000n, balance: 0n });
    expect(total).toMatchObject({ income: -20_000_000n, expense: -5_000_000n });
  });
});

describe('minutesSheet: the minutes read as the sheet of the meeting (spec #175, ticket #176)', () => {
  const pesos = (amount: number) => BigInt(amount) * 100n;
  // The tithes and the offerings live in the fund General, told apart by their class (issue 162).
  const sheetFunds = [
    ...funds,
    fund('gn', 'General', { kind: 'GENERAL' }),
    fund('tot', 'Diezmo de diezmos', { kind: 'TITHE_OF_TITHES' }),
    fund('kids', 'Gabinete infantil'),
  ];
  const member = (id: string, name: string): Member => ({ id, name, type: 'FAMILY', active: true });
  const members = [
    member('m-rios', 'Familia Ríos Prueba'),
    member('m-alvarez', 'Álvarez Inventado'),
    member('m-bernal', 'Bernal Castro'),
    member('m-zea', 'Zea Ficticia'),
  ];

  const tithe = (memberId: string | null, amount: number, extra: Partial<Entry> = {}) =>
    entry({ fundId: 'gn', incomeClass: 'TITHE', memberId, anonymous: memberId === null, amount: pesos(amount), concept: 'Diezmo', ...extra });
  const offering = (amount: number, concept: string, extra: Partial<Entry> = {}) =>
    entry({ fundId: 'gn', incomeClass: 'OFFERING', amount: pesos(amount), concept, ...extra });
  const expense = (amount: number, concept: string, extra: Partial<Entry> = {}) =>
    entry({ type: 'EXPENSE', fundId: 'gn', amount: pesos(amount), concept, ...extra });
  const titheOfTithes = (amount: number) =>
    entry({
      type: 'FUND_TRANSFER',
      fundId: 'gn',
      toFundId: 'tot',
      amount: pesos(amount),
      date: '2026-12-06',
      concept: 'Traslado al Diezmo de diezmos',
      // Recorded at the closing, after everything else.
      recordedAt: new Date('2026-12-06T23:00:00Z'),
    });

  /** The rows of the book the service hands over: `distribution` marks what the reparto of the closing created. */
  function sheetOf(taken: Entry[], before: Entry[] = [], distribution: Entry[] = [], closing: Partial<MinutesClosing> = {}) {
    const byId = new Map(taken.map((one) => [one.id, one]));
    const marked = new Set(distribution.map((one) => one.id));
    const rows = ledger(sheetFunds, taken, { members, accounts }).rows.map((row) => ({
      ...row,
      reversedType: byId.get(row.id)?.reversedType ?? null,
      earlier: row.date < '2026-11-16',
      distribution: marked.has(row.id),
    }));
    return minutesSheet(sheetFunds, accounts, rows, before, { opening: false, differences: [], countedCash: null, ...closing });
  }
  const kinds = (sheet: ReturnType<typeof sheetOf>) => sheet.blocks.map((block) => block.kind);
  const block = (sheet: ReturnType<typeof sheetOf>, kind: MinutesBlockKind) => sheet.blocks.find((one) => one.kind === kind)!;

  describe('the sheet of the 30th of November', () => {
    // Invented figures with the totals of the sheet: 15.024.000 + 781.000 = 15.805.000.
    const tithes = [
      tithe('m-rios', 5_000_000),
      tithe('m-bernal', 6_000_000, inNequi),
      tithe(null, 1_000_000),
      tithe('m-alvarez', 3_024_000, { accountId: 'a-np' }),
    ];
    const offerings = [offering(500_000, 'Ofrenda del culto'), offering(281_000, 'Ofrenda por transferencia', inNequi)];
    const distribution = [
      titheOfTithes(1_502_000),
      expense(8_000_000, 'Pastor principal', { date: '2026-12-06' }),
      expense(3_000_000, 'Pastora', { date: '2026-12-06', ...inNequi }),
      expense(1_200_000, 'Arriendo del templo', { date: '2026-12-06' }),
      entry({ type: 'FUND_TRANSFER', fundId: 'gn', toFundId: 'kids', amount: pesos(500_000), date: '2026-12-06', concept: 'Gabinete infantil' }),
    ];
    const bulbs = expense(45_000, 'Compra de bombillos', { date: '2026-11-25' });
    const sheet = sheetOf([...tithes, ...offerings, ...distribution, bulbs], [], distribution);

    it('adds up the summary as the sheet: total, distributed and what is left', () => {
      expect(sheet.summary).toEqual({
        tithes: pesos(15_024_000),
        offerings: pesos(781_000),
        fortnight: pesos(15_805_000),
        previous: 0n,
        total: pesos(15_805_000),
        distributed: pesos(14_202_000),
        left: pesos(1_603_000),
      });
    });

    it('reads its blocks in the order of the sheet, each with its subtotal', () => {
      expect(sheet.blocks.map((one) => [one.kind, one.subtotal])).toEqual([
        ['TITHES', pesos(15_024_000)],
        ['OFFERINGS', pesos(781_000)],
        ['DISTRIBUTION', pesos(14_202_000)],
        ['OTHER_EXPENSES', -pesos(45_000)],
      ]);
    });

    it('lists the tithes by member in alphabetical order, the anonymous ones last, with the subtotal of each account', () => {
      const block_ = block(sheet, 'TITHES');
      expect(block_.rows.map((row) => row.memberName ?? 'Anónimo')).toEqual([
        'Álvarez Inventado',
        'Bernal Castro',
        'Familia Ríos Prueba',
        'Anónimo',
      ]);
      expect(block_.byAccount).toEqual([
        { accountId: 'a-ef', name: 'Efectivo', amount: pesos(6_000_000) },
        { accountId: 'a-nt', name: 'Nequi del tesorero', amount: pesos(6_000_000) },
        { accountId: 'a-np', name: 'Nequi del pastor', amount: pesos(3_024_000) },
      ]);
    });

    it('puts the tithe of tithes first in the distribution, and keeps the other expenses apart', () => {
      expect(block(sheet, 'DISTRIBUTION').rows.map((row) => row.concept)).toEqual([
        'Traslado al Diezmo de diezmos',
        'Pastor principal',
        'Pastora',
        'Arriendo del templo',
        'Gabinete infantil',
      ]);
      expect(block(sheet, 'OTHER_EXPENSES').rows.map((row) => row.concept)).toEqual(['Compra de bombillos']);
    });
  });

  it('a closing of before the distribution: its transfer to the tithe of tithes is the distribution', () => {
    const sheet = sheetOf([tithe('m-zea', 100_000), titheOfTithes(10_000), expense(20_000, 'Aseo')]);

    expect(kinds(sheet)).toEqual(['TITHES', 'DISTRIBUTION', 'OTHER_EXPENSES']);
    expect(block(sheet, 'DISTRIBUTION').rows.map((row) => row.concept)).toEqual(['Traslado al Diezmo de diezmos']);
    expect(sheet.summary).toMatchObject({ total: pesos(100_000), distributed: pesos(10_000), left: pesos(90_000) });
  });

  it('the previous balance is the one of the fund General as the closing before left it', () => {
    const before = [
      tithe('m-zea', 300_000, { reconciliationId: 'before' }),
      offering(50_000, 'Ofrenda de antes', { reconciliationId: 'before' }),
      expense(100_000, 'Pago de antes', { reconciliationId: 'before' }),
      // Another fund is not part of it.
      entry({ fundId: 'building', amount: pesos(999_000), reconciliationId: 'before' }),
    ];
    const sheet = sheetOf([offering(40_000, 'Ofrenda')], before);

    expect(sheet.summary).toEqual({
      tithes: 0n,
      offerings: pesos(40_000),
      fortnight: pesos(40_000),
      previous: pesos(250_000),
      total: pesos(290_000),
      distributed: 0n,
      left: pesos(290_000),
    });
  });

  it('has a block for the incomes of other funds, the transfers, the reversals and the opening balances', () => {
    const transfer = entry({ type: 'ACCOUNT_TRANSFER', amount: pesos(300_000), toAccountId: 'a-nt', concept: 'Consignación' });
    const sheet = sheetOf([
      entry({ type: 'OPENING_BALANCE', fundId: 'building', amount: pesos(70_000), concept: 'Saldo inicial' }),
      entry({ fundId: 'building', amount: pesos(25_000), concept: 'Rifa del protemplo' }),
      transfer,
      entry({ type: 'FUND_TRANSFER', fundId: 'gn', toFundId: 'building', amount: pesos(10_000), concept: 'Al protemplo' }),
      entry({ type: 'REVERSAL', reversedType: 'EXPENSE', amount: pesos(40_000), concept: 'Compra de escobas', reversesId: 'x' }),
    ]);

    expect(sheet.blocks.map((one) => [one.kind, one.subtotal, one.rows.length])).toEqual([
      ['OPENING', pesos(70_000), 1],
      ['OTHER_INCOMES', pesos(25_000), 1],
      ['TRANSFERS', pesos(310_000), 2],
      ['REVERSALS', pesos(40_000), 1],
    ]);
    // None of these has amounts by account: only the tithes and the opening balances of the opening one.
    expect(sheet.blocks.filter((one) => one.kind !== 'OPENING').every((one) => one.byAccount.length === 0)).toBe(true);
  });

  it('a reversal of a tithe goes in its block and takes it back from the tithes of the summary', () => {
    const sheet = sheetOf([
      tithe('m-zea', 100_000),
      entry({ type: 'REVERSAL', reversedType: 'INCOME', fundId: 'gn', incomeClass: 'TITHE', memberId: 'm-bernal', amount: pesos(30_000), reversesId: 'x' }),
    ]);

    expect(sheet.summary).toMatchObject({ tithes: pesos(70_000), fortnight: pesos(70_000) });
    expect(block(sheet, 'TITHES').subtotal).toBe(pesos(100_000));
    expect(block(sheet, 'REVERSALS').subtotal).toBe(-pesos(30_000));
  });

  it('keeps the mark of an earlier date on the row, in the block it belongs to', () => {
    const late = offering(30_000, 'Ofrenda olvidada', { date: '2026-11-02' });
    const sheet = sheetOf([late, offering(10_000, 'Ofrenda del culto')]);

    expect(block(sheet, 'OFFERINGS').rows.map((row) => [row.concept, row.earlier])).toEqual([
      ['Ofrenda olvidada', true],
      ['Ofrenda del culto', false],
    ]);
  });

  it('with nothing taken there are no blocks', () => {
    expect(sheetOf([]).blocks).toEqual([]);
  });

  it('gives the same figures as the minutes before: every entry once, and the same income and expense', () => {
    const taken = [
      tithe('m-rios', 100_000),
      tithe(null, 20_000, inNequi),
      offering(30_000, 'Ofrenda'),
      entry({ fundId: 'building', amount: pesos(5_000), concept: 'Rifa' }),
      expense(15_000, 'Aseo'),
      titheOfTithes(12_000),
      entry({ type: 'ACCOUNT_TRANSFER', amount: pesos(8_000), toAccountId: 'a-nt' }),
      entry({ type: 'REVERSAL', reversedType: 'INCOME', fundId: 'gn', incomeClass: 'OFFERING', amount: pesos(3_000), reversesId: 'x' }),
      entry({ type: 'REVERSAL', reversedType: 'EXPENSE', amount: pesos(2_000), reversesId: 'y' }),
    ];
    const sheet = sheetOf(taken);
    const { total } = minutesTotals(sheetFunds, taken, taken, accounts);
    const all = sheet.blocks.flatMap((one) => one.rows);

    expect(all.map((row) => row.id).sort()).toEqual(taken.map((one) => one.id).sort());
    expect(all.reduce((sum, row) => sum + row.net, 0n)).toBe(total.income - total.expense);
    expect(sheet.summary.tithes + sheet.summary.offerings).toBe(pesos(147_000));
  });

  describe('the distribution its closing passed to the book (issue 165)', () => {
    // The lines of the distribution, in the order the treasurer left them: each part one entry.
    const lineOf = (id: string, position: number, part = 0) => ({ distributionLine: { id, position, part } });
    const rent = expense(1_200_000, 'Arriendo del templo', { date: '2026-12-16', accountId: 'a-np', lineItemId: 'r-rent' });
    const pastorInCash = expense(1_800_000, 'Pastor Samuel Ortiz', { date: '2026-12-16' });
    const pastorInNequi = expense(1_200_000, 'Pastor Samuel Ortiz', { date: '2026-12-16', ...inNequi });
    const tot = entry({ type: 'FUND_TRANSFER', fundId: 'gn', toFundId: 'tot', amount: pesos(144_000), date: '2026-12-16', concept: 'Diezmo de diezmos', ...inNequi });
    const kids = entry({ type: 'FUND_TRANSFER', fundId: 'gn', toFundId: 'kids', amount: pesos(150_000), date: '2026-12-16', concept: 'Gabinete infantil' });
    const marks = new Map<string, Partial<MinutesRow>>([
      // Saved in the book in any order: they were all recorded at the same moment.
      [kids.id, lineOf('l-kids', 3)],
      [pastorInNequi.id, lineOf('l-pastor', 1, 1)],
      [rent.id, lineOf('l-rent', 2)],
      [pastorInCash.id, lineOf('l-pastor', 1, 0)],
      [tot.id, lineOf('l-tot', 0)],
    ]);
    const distribution = [kids, pastorInNequi, rent, pastorInCash, tot];
    const taken = [tithe('m-zea', 1_440_000), offering(5_000_000, 'Ofrenda'), expense(50_000, 'Bombillos'), ...distribution];

    /** The rows as the service hands them over, with their line of the distribution. */
    function marked(rows: Entry[], before: Entry[] = [], closing: Partial<MinutesClosing> = {}, extra: Map<string, Partial<MinutesRow>> = marks) {
      const byId = new Map(rows.map((one) => [one.id, one]));
      const lines = ledger(sheetFunds, rows, { members, accounts }).rows.map((row) => ({
        ...row,
        reversedType: byId.get(row.id)?.reversedType ?? null,
        distribution: extra.has(row.id) && byId.get(row.id)?.type !== 'REVERSAL',
        ...extra.get(row.id),
      }));
      return minutesSheet(sheetFunds, accounts, lines, before, { opening: false, differences: [], countedCash: null, ...closing });
    }

    it('reads the distribution line by line and part by part, the tithe of tithes first', () => {
      const rows = marked(taken).blocks.find((one) => one.kind === 'DISTRIBUTION')!.rows;

      expect(rows.map((row) => [row.concept, row.accountId, row.amount])).toEqual([
        ['Diezmo de diezmos', 'a-nt', pesos(144_000)],
        ['Pastor Samuel Ortiz', 'a-ef', pesos(1_800_000)],
        ['Pastor Samuel Ortiz', 'a-nt', pesos(1_200_000)],
        ['Arriendo del templo', 'a-np', pesos(1_200_000)],
        ['Gabinete infantil', 'a-ef', pesos(150_000)],
      ]);
    });

    it('says what there was to distribute, what was distributed and what is left, in all and in each account', () => {
      const available = [
        { accountId: 'a-ef', name: 'Efectivo', available: pesos(3_250_000) },
        { accountId: 'a-nt', name: 'Nequi del tesorero', available: pesos(2_637_500) },
        { accountId: 'a-np', name: 'Nequi del pastor', available: pesos(1_400_000) },
        // An account with nothing and nothing distributed from it is not said.
        { accountId: 'a-later', name: 'Cuenta creada después', available: 0n },
      ];

      expect(marked(taken, [], { available }).distribution).toEqual({
        available: pesos(7_287_500),
        distributed: pesos(4_494_000),
        left: pesos(2_793_500),
        accounts: [
          { accountId: 'a-ef', name: 'Efectivo', available: pesos(3_250_000), distributed: pesos(1_950_000), left: pesos(1_300_000) },
          { accountId: 'a-nt', name: 'Nequi del tesorero', available: pesos(2_637_500), distributed: pesos(1_344_000), left: pesos(1_293_500) },
          { accountId: 'a-np', name: 'Nequi del pastor', available: pesos(1_400_000), distributed: pesos(1_200_000), left: pesos(200_000) },
        ],
        overdrafts: [],
      });
      expect(marked([tithe('m-zea', 100_000)], [], { available }).distribution).toBeNull();
    });

    it('leaves the minutes closed before it as they were: no line marked, no money of the block', () => {
      const transfer = titheOfTithes(144_000);
      const old = sheetOf([tithe('m-zea', 1_440_000), transfer], [], [transfer], {
        available: [{ accountId: 'a-ef', name: 'Efectivo', available: pesos(1_440_000) }],
      });

      expect(block(old, 'DISTRIBUTION').rows.map((row) => row.concept)).toEqual(['Traslado al Diezmo de diezmos']);
      expect(old.distribution).toBeNull();
    });

    it('never takes an income into the distribution, even marked', () => {
      const gift = offering(70_000, 'Ofrenda especial');
      const sheet = marked([gift], [], {}, new Map([[gift.id, lineOf('l-x', 0)]]));

      expect(sheet.blocks.map((one) => one.kind)).toEqual(['OFFERINGS']);
      expect(sheet.summary).toMatchObject({ offerings: pesos(70_000), distributed: 0n, left: pesos(70_000) });
    });

    it('takes the reversal of a line of a distribution before off what was distributed, so what is left still adds up', () => {
      const undone = entry({
        type: 'REVERSAL',
        reversedType: 'EXPENSE',
        fundId: 'gn',
        amount: pesos(1_200_000),
        concept: 'Anulación: Arriendo del templo',
        reversesId: 'e-old-rent',
      });
      const undoneTransfer = entry({
        type: 'REVERSAL',
        reversedType: 'FUND_TRANSFER',
        fundId: 'gn',
        toFundId: 'kids',
        amount: pesos(150_000),
        concept: 'Anulación: Gabinete infantil',
        reversesId: 'e-old-kids',
      });
      // The reversal of an expense recorded loose stays where it was: only in its block.
      const loose = entry({ type: 'REVERSAL', reversedType: 'EXPENSE', fundId: 'gn', amount: pesos(40_000), concept: 'Anulación: Escobas', reversesId: 'e-old-loose' });
      const before = [entry({ fundId: 'gn', incomeClass: 'OFFERING', amount: pesos(2_000_000), reconciliationId: 'before' })];
      const sheet = marked(
        [offering(100_000, 'Ofrenda'), pastorInCash, undone, undoneTransfer, loose],
        before,
        {},
        new Map<string, Partial<MinutesRow>>([
          [pastorInCash.id, lineOf('l-pastor', 0)],
          [undone.id, { reversesDistribution: true }],
          [undoneTransfer.id, { reversesDistribution: true }],
        ]),
      );

      const of = (kind: MinutesBlockKind) => sheet.blocks.find((one) => one.kind === kind)!;
      expect(of('DISTRIBUTION').subtotal).toBe(pesos(1_800_000));
      expect(of('REVERSALS').rows).toHaveLength(3);
      expect(sheet.summary).toMatchObject({ total: pesos(2_100_000), distributed: pesos(450_000), left: pesos(1_650_000) });
    });
  });

  describe('the control at the end of the minutes (ticket #177)', () => {
    const taken = [tithe('m-zea', 100_000), offering(40_000, 'Ofrenda', inNequi)];
    const differences = closingDifferences(taken, accounts, {
      'a-ef': { amount: pesos(80_000), note: 'Se dio vuelto de más' },
      'a-nt': { amount: pesos(40_000), note: null },
    });

    it('has each account of the closing with the book, the real money, the difference and its note', () => {
      const { control } = sheetOf(taken, [], [], { differences });

      expect(control!.accounts.map((one) => [one.name, one.expected, one.real, one.difference, one.note])).toEqual([
        ['Efectivo', pesos(100_000), pesos(80_000), -pesos(20_000), 'Se dio vuelto de más'],
        ['Nequi del tesorero', pesos(40_000), pesos(40_000), 0n, null],
      ]);
      expect(control!.countedCash).toBeNull();
    });

    it('has the counted cash and its difference when it was noted', () => {
      const countedCash = countedCashCheck(sheetFunds, taken, 'now', pesos(90_000), accounts);
      const { control } = sheetOf(taken, [], [], { differences, countedCash });

      expect(control!.countedCash).toEqual(countedCash);
    });
  });

  describe('the minutes of the opening (ticket #177)', () => {
    const opening = (fundId: string, accountId: string, amount: number) =>
      entry({ type: 'OPENING_BALANCE', fundId, accountId, amount: pesos(amount), concept: 'Saldo inicial', date: '2026-09-30' });
    const balances = [
      // The tithes and the offerings of before add up in one opening balance of the fund General (issue 162).
      opening('gn', 'a-ef', 1_250_000),
      opening('building', 'a-nt', 2_340_000),
    ];
    const square = closingDifferences(balances, accounts, {
      'a-ef': { amount: pesos(1_250_000), note: null },
      'a-nt': { amount: pesos(2_340_000), note: null },
      'a-np': { amount: 0n, note: null },
    });
    const sheet = sheetOf(balances, [], [], { opening: true, differences: square });

    it('has the block of the opening balances by account, one with nothing in it too', () => {
      expect(kinds(sheet)).toEqual(['OPENING']);
      expect(block(sheet, 'OPENING').byAccount).toEqual([
        { accountId: 'a-ef', name: 'Efectivo', amount: pesos(1_250_000) },
        { accountId: 'a-nt', name: 'Nequi del tesorero', amount: pesos(2_340_000) },
        { accountId: 'a-np', name: 'Nequi del pastor', amount: 0n },
      ]);
    });

    it('gives the same figures as before: the block and its accounts add up what was loaded', () => {
      const { total, byAccount } = minutesTotals(sheetFunds, balances, balances, accounts);
      const opened = block(sheet, 'OPENING');

      expect(opened.subtotal).toBe(total.balance);
      expect(opened.byAccount.reduce((sum, line) => sum + line.amount, 0n)).toBe(total.balance);
      expect(opened.byAccount.filter((line) => line.amount).map((line) => [line.accountId, line.amount])).toEqual(
        byAccount.filter((line) => line.balance).map((line) => [line.id, line.balance]),
      );
      expect(opened.rows).toHaveLength(balances.length);
    });

    it('has no control: there was no count', () => {
      expect(sheet.control).toBeNull();
    });

    it('keeps on its account a real money that did not square, with its note', () => {
      const differences = closingDifferences(balances, accounts, {
        'a-ef': { amount: pesos(1_230_000), note: 'Faltan dos billetes' },
        'a-nt': { amount: pesos(2_340_000), note: null },
      });
      const [cash, nequi] = block(sheetOf(balances, [], [], { opening: true, differences }), 'OPENING').byAccount;

      expect(cash.check).toMatchObject({ real: pesos(1_230_000), difference: -pesos(20_000), note: 'Faltan dos billetes' });
      expect(nequi.check).toBeUndefined();
    });

    it('has no distribution: a transfer to the tithe of tithes it took is one more transfer', () => {
      const taken = [...balances, tithe('m-zea', 100_000), titheOfTithes(10_000)];
      const withTithe = sheetOf(taken, [], [], { opening: true, differences: square });

      // What else it took reads as in any minutes.
      expect(kinds(withTithe)).toEqual(['OPENING', 'TITHES', 'TRANSFERS']);
      expect(block(withTithe, 'TRANSFERS').subtotal).toBe(pesos(10_000));
      expect(withTithe.summary.distributed).toBe(0n);
    });
  });
});

describe('an entry reversed after its meeting (spec 175, ticket 178)', () => {
  const closed = [
    { id: 'november', fortnight: '2026-11-30', opening: false },
    { id: 'december', fortnight: '2026-12-15', opening: false },
  ];
  const tithe = entry({ id: 'tithe', fundId: 'tithes', memberId: 'm', reconciliationId: 'november' });
  const reversal = (reconciliationId: string | null) =>
    entry({ type: 'REVERSAL', reversedType: 'INCOME', reversesId: 'tithe', fundId: 'tithes', reconciliationId });

  it('says which closed reconciliation took the reversal of each one', () => {
    expect(laterReversals([tithe, reversal('december'), entry()], closed)).toEqual(
      new Map([['tithe', { takenBy: { id: 'december', fortnight: '2026-12-15', opening: false } }]]),
    );
  });

  it('is pending while no reconciliation has taken the reversal', () => {
    expect(laterReversals([tithe, reversal(null)], closed)).toEqual(new Map([['tithe', { takenBy: null }]]));
  });

  it('is still pending while the reconciliation that has it is not closed', () => {
    expect(laterReversals([tithe, reversal('open')], closed)).toEqual(new Map([['tithe', { takenBy: null }]]));
  });

  it('says nothing of what nobody reversed', () => {
    expect(laterReversals([tithe, entry()], closed)).toEqual(new Map());
  });
});
