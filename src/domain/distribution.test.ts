import { describe, expect, it } from 'vitest';
import type { MoneyAccount } from './accounts';
import type { CatalogItem } from './catalog';
import {
  accountToSplit,
  availableAtClosing,
  availableMoney,
  conceptMissing,
  distributionLineSnapshot,
  distributionSheet,
  distributionEntries,
  distributionTemplate,
  MAX_DISTRIBUTION_LINES,
  partAmount,
  planDistribution,
  type DistributionCatalogs,
  type DistributionLine,
  type DistributionLineInput,
} from './distribution';
import type { Fund } from './funds';
import type { Entry } from './ledger';
import type { LineItem } from './line-items';

const PESO = 100n;
const pesos = (amount: number) => BigInt(amount) * PESO;

const fund = (id: string, name: string, kind: Fund['kind'] = 'REGULAR', active = true): Fund => ({
  id,
  name,
  kind,
  active,
  restricted: false,
});

const general = fund('f-general', 'General', 'GENERAL');
const titheFund = fund('f-dd', 'Diezmo de diezmos', 'TITHE_OF_TITHES');
const children = fund('f-children', 'Gabinete infantil');
const funds = [general, titheFund, children];

const account = (id: string, name: string, kind: MoneyAccount['kind'] = 'REGULAR', active = true): MoneyAccount => ({
  id,
  name,
  kind,
  active,
});

const cash = account('a-cash', 'Efectivo', 'CASH');
const treasurerNequi = account('a-nt', 'Nequi del tesorero');
const pastorNequi = account('a-np', 'Nequi del pastor');
const closedEmpty = account('a-closed', 'Cuenta cerrada', 'REGULAR', false);
const accounts = [cash, treasurerNequi, pastorNequi, closedEmpty];

const ministry = (id: string, name: string, kind: CatalogItem['kind'] = 'REGULAR', active = true): CatalogItem => ({
  id,
  name,
  kind,
  active,
  protected: kind === 'ADMINISTRATION',
});

const administration = ministry('m-admin', 'Administración', 'ADMINISTRATION');
const praise = ministry('m-praise', 'Alabanza');
const youth = ministry('m-youth', 'Jóvenes', 'REGULAR', false);
const ministries = [administration, praise, youth];

const item = (overrides: Partial<LineItem> & { id: string; name: string }): LineItem => {
  const kind = overrides.kind ?? 'REGULAR';
  return {
    active: true,
    kind,
    protected: kind !== 'REGULAR',
    type: 'PAYMENT',
    ministryId: administration.id,
    toFundId: null,
    ...overrides,
  };
};

const tithe = item({
  id: 'r-dd',
  name: 'Diezmo de diezmos',
  kind: 'TITHE_OF_TITHES',
  type: 'TRANSFER',
  ministryId: null,
  toFundId: titheFund.id,
});
const payroll = item({ id: 'r-payroll', name: 'Nómina', kind: 'PAYROLL' });
const rent = item({ id: 'r-rent', name: 'Arriendo' });
const sound = item({ id: 'r-sound', name: 'Sonido', ministryId: praise.id });
const cabinet = item({
  id: 'r-children',
  name: 'Gabinete infantil',
  type: 'TRANSFER',
  ministryId: null,
  toFundId: children.id,
});
const others = item({
  id: 'r-others',
  name: 'Otros gastos',
  kind: 'OTHER_EXPENSES',
});
const oldItem = item({ id: 'r-old', name: 'Viejo', active: false });
const lineItems = [others, sound, rent, tithe, oldItem, cabinet, payroll];

const catalogs: DistributionCatalogs = { lineItems, accounts, ministries };

const entry = (overrides: Partial<Entry> & Pick<Entry, 'id' | 'type' | 'amount'>): Entry => ({
  date: '2026-12-13',
  concept: 'Movimiento',
  fundId: general.id,
  accountId: cash.id,
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date('2026-12-13T15:00:00Z'),
  reconciliationId: null,
  ...overrides,
});

const line = (id: string, lineItemId: string, parts: [string, number][], extra: Partial<DistributionLine> = {}): DistributionLine => ({
  id,
  lineItemId,
  concept: '',
  ministryId: null,
  parts: parts.map(([accountId, amount]) => ({
    accountId,
    amount: pesos(amount),
  })),
  ...extra,
});

const ids = () => {
  let next = 0;
  return () => `new-${++next}`;
};

describe('availableMoney', () => {
  const entries = [
    entry({
      id: 'e1',
      type: 'OPENING_BALANCE',
      amount: pesos(1_000_000),
      reconciliationId: 'r-old',
    }),
    entry({
      id: 'e2',
      type: 'INCOME',
      incomeClass: 'TITHE',
      amount: pesos(2_500_000),
      memberId: 'mb-1',
    }),
    entry({
      id: 'e3',
      type: 'INCOME',
      incomeClass: 'OFFERING',
      amount: pesos(1_800_000),
      accountId: treasurerNequi.id,
    }),
    entry({
      id: 'e4',
      type: 'INCOME',
      incomeClass: 'OFFERING',
      amount: pesos(1_400_000),
      accountId: pastorNequi.id,
    }),
    entry({
      id: 'e5',
      type: 'EXPENSE',
      amount: pesos(250_000),
      ministryId: administration.id,
      lineItemId: rent.id,
    }),
    entry({
      id: 'e6',
      type: 'ACCOUNT_TRANSFER',
      amount: pesos(162_500),
      accountId: treasurerNequi.id,
      toAccountId: cash.id,
    }),
    entry({
      id: 'e7',
      type: 'EXPENSE',
      amount: pesos(162_500),
      accountId: treasurerNequi.id,
      ministryId: administration.id,
    }),
    entry({
      id: 'e8',
      type: 'OPENING_BALANCE',
      fundId: children.id,
      amount: pesos(300_000),
    }),
  ];

  it('is the balance of the fund General in each account, loose expenses already taken off', () => {
    expect(availableMoney(funds, entries, accounts)).toEqual([
      { accountId: cash.id, name: 'Efectivo', available: pesos(3_412_500) },
      {
        accountId: treasurerNequi.id,
        name: 'Nequi del tesorero',
        available: pesos(1_475_000),
      },
      {
        accountId: pastorNequi.id,
        name: 'Nequi del pastor',
        available: pesos(1_400_000),
      },
    ]);
  });

  it('takes off what the fund General moved to another fund at a meeting before and ignores what the other funds hold', () => {
    const moved = [
      ...entries,
      entry({
        id: 'e9',
        type: 'FUND_TRANSFER',
        amount: pesos(412_500),
        toFundId: children.id,
        reconciliationId: 'r-old',
      }),
    ];

    expect(availableMoney(funds, moved, accounts)[0]).toEqual({
      accountId: cash.id,
      name: 'Efectivo',
      available: pesos(3_000_000),
    });
  });

  it('is the money before the distribution of this meeting, as the real money compares it', () => {
    const pending = [
      ...entries,
      entry({
        id: 'e9',
        type: 'FUND_TRANSFER',
        amount: pesos(412_500),
        toFundId: children.id,
      }),
    ];

    expect(availableMoney(funds, pending, accounts)[0]).toEqual({
      accountId: cash.id,
      name: 'Efectivo',
      available: pesos(3_412_500),
    });
  });

  it('shows a deactivated account while the fund General holds money in it', () => {
    const left = [
      ...entries,
      entry({
        id: 'e10',
        type: 'INCOME',
        incomeClass: 'OFFERING',
        amount: pesos(5_000),
        accountId: closedEmpty.id,
      }),
    ];

    expect(availableMoney(funds, left, accounts).map((money) => money.name)).toEqual([
      'Efectivo',
      'Nequi del tesorero',
      'Nequi del pastor',
      'Cuenta cerrada',
    ]);
  });
  it('keeps a deactivated account while a line of the distribution has a part in it, so the accounts add up', () => {
    const lines = [{ parts: [{ accountId: closedEmpty.id, amount: pesos(50_000) }] }];

    const available = availableMoney(funds, entries, accounts, lines);
    expect(available.at(-1)).toEqual({ accountId: closedEmpty.id, name: 'Cuenta cerrada', available: 0n });
    const sheet = distributionSheet(available, lines);
    expect(sheet.accounts.reduce((sum, row) => sum + row.distributed, 0n)).toBe(sheet.distributed);
    expect(sheet.accounts.at(-1)).toMatchObject({ distributed: pesos(50_000), left: pesos(-50_000) });
  });
});

describe('availableAtClosing: what a closed meeting had to distribute (issue 165)', () => {
  it('is the money of the fund General in each account before the distribution of that closing, in every account', () => {
    const atClosing = [
      entry({ id: 'e1', type: 'INCOME', incomeClass: 'OFFERING', amount: pesos(3_000_000), reconciliationId: 'r-1' }),
      entry({ id: 'e2', type: 'INCOME', incomeClass: 'OFFERING', amount: pesos(500_000), accountId: pastorNequi.id, reconciliationId: 'r-1' }),
      entry({ id: 'e3', type: 'EXPENSE', amount: pesos(1_800_000), lineItemId: payroll.id, distributionLineId: 'l-1', reconciliationId: 'r-1' }),
      entry({ id: 'e4', type: 'FUND_TRANSFER', amount: pesos(300_000), toFundId: titheFund.id, reconciliationId: 'r-1' }),
      entry({ id: 'e5', type: 'EXPENSE', amount: pesos(100_000), reconciliationId: 'r-1' }),
    ];

    expect(availableAtClosing(funds, atClosing, 'r-1', accounts)).toEqual([
      { accountId: cash.id, name: 'Efectivo', available: pesos(2_900_000) },
      { accountId: treasurerNequi.id, name: 'Nequi del tesorero', available: 0n },
      { accountId: pastorNequi.id, name: 'Nequi del pastor', available: pesos(500_000) },
      { accountId: closedEmpty.id, name: 'Cuenta cerrada', available: 0n },
    ]);
  });
});

describe('partAmount', () => {
  it('reads whole pesos as the treasurer types them, and nothing or a mistake as zero', () => {
    expect(partAmount('1.200.000')).toBe(pesos(1_200_000));
    expect(partAmount('150000')).toBe(pesos(150_000));
    expect(partAmount('')).toBe(0n);
    expect(partAmount('12,5')).toBe(0n);
  });
});

describe('distributionSheet', () => {
  const available = [
    { accountId: cash.id, name: 'Efectivo', available: pesos(3_250_000) },
    {
      accountId: treasurerNequi.id,
      name: 'Nequi del tesorero',
      available: pesos(2_637_500),
    },
    {
      accountId: pastorNequi.id,
      name: 'Nequi del pastor',
      available: pesos(1_400_000),
    },
  ];

  it('adds up what is distributed and what is left, in all and by account', () => {
    const lines = [
      line('l1', tithe.id, [[cash.id, 144_000]]),
      line('l2', payroll.id, [
        [cash.id, 1_800_000],
        [treasurerNequi.id, 1_200_000],
      ]),
      line('l3', payroll.id, [[treasurerNequi.id, 400_000]]),
      line('l4', rent.id, [[pastorNequi.id, 1_200_000]]),
      line('l5', cabinet.id, [[cash.id, 0]]),
    ];

    expect(distributionSheet(available, lines)).toEqual({
      available: pesos(7_287_500),
      distributed: pesos(4_744_000),
      left: pesos(2_543_500),
      overdrafts: [],
      accounts: [
        {
          accountId: cash.id,
          name: 'Efectivo',
          available: pesos(3_250_000),
          distributed: pesos(1_944_000),
          left: pesos(1_306_000),
        },
        {
          accountId: treasurerNequi.id,
          name: 'Nequi del tesorero',
          available: pesos(2_637_500),
          distributed: pesos(1_600_000),
          left: pesos(1_037_500),
        },
        {
          accountId: pastorNequi.id,
          name: 'Nequi del pastor',
          available: pesos(1_400_000),
          distributed: pesos(1_200_000),
          left: pesos(200_000),
        },
      ],
    });
  });

  it('leaves everything there with no lines, and goes below zero when an account is overdrawn', () => {
    expect(distributionSheet(available, [])).toMatchObject({
      distributed: 0n,
      left: pesos(7_287_500),
    });
    const over = distributionSheet(available, [line('l1', rent.id, [[pastorNequi.id, 1_600_000]])]);
    expect(over.accounts[2]).toMatchObject({
      distributed: pesos(1_600_000),
      left: -pesos(200_000),
    });
  });
});

describe('the overdraft of an account (issue 166)', () => {
  const available = [
    { accountId: cash.id, name: 'Efectivo', available: pesos(1_000_000) },
    { accountId: treasurerNequi.id, name: 'Nequi del tesorero', available: pesos(500_000) },
    { accountId: pastorNequi.id, name: 'Nequi del pastor', available: pesos(1_400_000) },
  ];

  it('warns of each account whose parts add up to more than it holds, saying how much is missing', () => {
    const sheet = distributionSheet(available, [
      line('l1', payroll.id, [
        [cash.id, 900_000],
        [treasurerNequi.id, 300_000],
      ]),
      line('l2', payroll.id, [[treasurerNequi.id, 300_000]]),
      line('l3', rent.id, [[pastorNequi.id, 1_600_000]]),
    ]);

    expect(sheet.overdrafts).toEqual([
      {
        accountId: treasurerNequi.id,
        missing: pesos(100_000),
        message: 'Faltan $100.000 en Nequi del tesorero. Cambie la cuenta de alguna línea o baje un monto.',
      },
      {
        accountId: pastorNequi.id,
        missing: pesos(200_000),
        message: 'Faltan $200.000 en Nequi del pastor. Cambie la cuenta de alguna línea o baje un monto.',
      },
    ]);
  });

  it('does not warn of an account used to the last peso', () => {
    expect(distributionSheet(available, [line('l1', rent.id, [[pastorNequi.id, 1_400_000]])]).overdrafts).toEqual([]);
  });

  it('does not warn of an account the book already has below zero while no line takes from it', () => {
    const owing = [{ accountId: cash.id, name: 'Efectivo', available: -pesos(50_000) }];

    expect(distributionSheet(owing, [line('l1', rent.id, [[cash.id, 0]])]).overdrafts).toEqual([]);
    expect(distributionSheet(owing, [line('l1', rent.id, [[cash.id, 10_000]])]).overdrafts).toMatchObject([{ missing: pesos(60_000) }]);
  });
});

describe('accountToSplit: the account of the part that Dividir adds (issue 166)', () => {
  it('is the first active account the line does not use, in the order of the catalog', () => {
    expect(accountToSplit([{ accountId: cash.id }], accounts)).toEqual(treasurerNequi);
    expect(accountToSplit([{ accountId: treasurerNequi.id }], accounts)).toEqual(cash);
    expect(accountToSplit([{ accountId: cash.id }, { accountId: treasurerNequi.id }], accounts)).toEqual(pastorNequi);
  });

  it('is none when the line already uses every active account', () => {
    expect(accountToSplit([{ accountId: cash.id }, { accountId: treasurerNequi.id }, { accountId: pastorNequi.id }], accounts)).toBeUndefined();
  });
});

describe('distributionTemplate', () => {
  it('brings a line divided between accounts with the same parts (issue 166)', () => {
    const parts: [string, number][] = [
      [cash.id, 1_800_000],
      [treasurerNequi.id, 1_200_000],
    ];
    const previous = [line('l1', payroll.id, parts, { concept: 'Pastor Samuel Ortiz', ministryId: administration.id })];

    expect(distributionTemplate(previous, catalogs, ids(), pesos(144_000))).toEqual([
      line('new-1', tithe.id, [[cash.id, 144_000]]),
      line('new-2', payroll.id, parts, { concept: 'Pastor Samuel Ortiz', ministryId: administration.id }),
    ]);
  });

  it('starts the first one with every active line item in zero, in the order of the catalog, but Otros gastos', () => {
    expect(distributionTemplate(null, catalogs, ids(), pesos(144_000))).toEqual([
      {
        id: 'new-1',
        lineItemId: tithe.id,
        concept: '',
        ministryId: null,
        parts: [{ accountId: cash.id, amount: pesos(144_000) }],
      },
      {
        id: 'new-2',
        lineItemId: payroll.id,
        concept: '',
        ministryId: administration.id,
        parts: [{ accountId: cash.id, amount: 0n }],
      },
      {
        id: 'new-3',
        lineItemId: rent.id,
        concept: '',
        ministryId: administration.id,
        parts: [{ accountId: cash.id, amount: 0n }],
      },
      {
        id: 'new-4',
        lineItemId: cabinet.id,
        concept: '',
        ministryId: null,
        parts: [{ accountId: cash.id, amount: 0n }],
      },
      {
        id: 'new-5',
        lineItemId: sound.id,
        concept: '',
        ministryId: praise.id,
        parts: [{ accountId: cash.id, amount: 0n }],
      },
    ]);
  });

  it('starts with Administración a line item whose ministry was deactivated (issue 271)', () => {
    const inactive = { ...catalogs, ministries: [administration, { ...praise, active: false }, youth] };

    expect(distributionTemplate(null, inactive, ids(), pesos(144_000)).find((copy) => copy.lineItemId === sound.id)?.ministryId).toBe(
      administration.id,
    );
  });

  it('copies the last closed one: line items, concepts, amounts, accounts and ministries, with new ids', () => {
    const previous = [
      line('p1', tithe.id, [[cash.id, 144_000]]),
      line(
        'p2',
        payroll.id,
        [
          [cash.id, 1_800_000],
          [treasurerNequi.id, 1_200_000],
        ],
        { concept: 'Pastor Samuel Ortiz', ministryId: administration.id },
      ),
      line('p3', payroll.id, [[treasurerNequi.id, 400_000]], {
        concept: 'Tesorera Lucía Vargas',
        ministryId: administration.id,
      }),
      line('p4', sound.id, [[pastorNequi.id, 0]], {
        concept: 'Cables',
        ministryId: praise.id,
      }),
    ];

    expect(distributionTemplate(previous, catalogs, ids(), pesos(144_000))).toEqual([
      { ...previous[0], id: 'new-1' },
      { ...previous[1], id: 'new-2' },
      { ...previous[2], id: 'new-3' },
      { ...previous[3], id: 'new-4' },
    ]);
  });

  it('leaves out the lines of Otros gastos and of a line item deactivated since', () => {
    const previous = [
      line('p1', rent.id, [[cash.id, 1_200_000]], {
        concept: 'Arriendo del templo',
        ministryId: administration.id,
      }),
      line('p2', others.id, [[cash.id, 150_000]], {
        concept: 'Ayuda por calamidad',
        ministryId: administration.id,
      }),
      line('p3', oldItem.id, [[cash.id, 10_000]], {
        concept: 'Ya no se paga',
        ministryId: administration.id,
      }),
    ];

    expect(distributionTemplate(previous, catalogs, ids(), pesos(144_000)).map((copy) => copy.concept)).toEqual(['', 'Arriendo del templo']);
  });

  it('moves a part to Efectivo when its account was deactivated, and a line to the ministry of its line item when its own was', () => {
    const previous = [
      line(
        'p1',
        rent.id,
        [
          [cash.id, 100_000],
          [closedEmpty.id, 50_000],
        ],
        { concept: 'Arriendo', ministryId: youth.id },
      ),
      line('p2', sound.id, [[closedEmpty.id, 20_000]], {
        concept: 'Cables',
        ministryId: youth.id,
      }),
    ];

    expect(distributionTemplate(previous, catalogs, ids(), pesos(144_000))).toEqual([
      line('new-1', tithe.id, [[cash.id, 144_000]]),
      {
        id: 'new-2',
        lineItemId: rent.id,
        concept: 'Arriendo',
        ministryId: administration.id,
        parts: [{ accountId: cash.id, amount: pesos(150_000) }],
      },
      {
        id: 'new-3',
        lineItemId: sound.id,
        concept: 'Cables',
        ministryId: praise.id,
        parts: [{ accountId: cash.id, amount: pesos(20_000) }],
      },
    ]);
  });

  it('copies with Administración a line whose ministry and that of its line item were deactivated (issue 271)', () => {
    const inactive = { ...catalogs, ministries: [administration, { ...praise, active: false }, youth] };
    const previous = [line('p1', sound.id, [[cash.id, 20_000]], { concept: 'Cables', ministryId: praise.id })];

    expect(distributionTemplate(previous, inactive, ids(), pesos(144_000))[1]).toEqual(
      line('new-2', sound.id, [[cash.id, 20_000]], { concept: 'Cables', ministryId: administration.id }),
    );
  });

  it('starts with the tithe of tithes with the proposal of this meeting, never the amount of the last one (issue 167)', () => {
    const previous = [
      line('p1', rent.id, [[cash.id, 1_200_000]], { concept: 'Arriendo del templo', ministryId: administration.id }),
      line('p2', tithe.id, [
        [pastorNequi.id, 0],
        [treasurerNequi.id, 100_000],
      ]),
      line('p3', tithe.id, [[cash.id, 5_000]]),
    ];

    expect(distributionTemplate(previous, catalogs, ids(), pesos(150_000))).toEqual([
      line('new-1', tithe.id, [[treasurerNequi.id, 150_000]]),
      line('new-2', rent.id, [[cash.id, 1_200_000]], { concept: 'Arriendo del templo', ministryId: administration.id }),
    ]);
  });

  it('proposes it in Efectivo when the account of the last one was deactivated, and in zero with no tithes', () => {
    const previous = [line('p1', tithe.id, [[closedEmpty.id, 100_000]])];

    expect(distributionTemplate(previous, catalogs, ids(), 0n)).toEqual([line('new-1', tithe.id, [[cash.id, 0]])]);
  });
});

describe('planDistribution', () => {
  const open = { status: 'OPEN', opening: false } as const;
  const input = (
    id: string,
    lineItemId: string,
    parts: [string, string][],
    extra: Partial<DistributionLineInput> = {},
  ): DistributionLineInput => ({
    id,
    lineItemId,
    concept: '',
    ministryId: null,
    parts: parts.map(([accountId, amount]) => ({ accountId, amount })),
    ...extra,
  });
  const LINE_1 = '0b6f6d3e-2a43-4d55-9f43-111111111111';
  const LINE_2 = '0b6f6d3e-2a43-4d55-9f43-222222222222';
  const LINE_3 = '0b6f6d3e-2a43-4d55-9f43-333333333333';

  it('is kept only in an open reconciliation that is not the one of the opening balances', () => {
    const lines = [input(LINE_1, rent.id, [[cash.id, '1.000']])];
    expect(planDistribution(null, [], lines, catalogs)).toEqual({
      ok: false,
      errors: ['No hay una conciliación abierta.'],
    });
    expect(planDistribution({ status: 'CLOSED', opening: false }, [], lines, catalogs)).toEqual({
      ok: false,
      errors: ['La conciliación ya está cerrada: no se reabre.'],
    });
    expect(planDistribution({ status: 'OPEN', opening: true }, [], lines, catalogs)).toEqual({
      ok: false,
      errors: ['La conciliación de los saldos iniciales no tiene reparto.'],
    });
  });

  it.each([
    ['both with money', '144.000', '144.000'],
    ['one in zero', '144.000', ''],
  ])('takes only one line of the tithe of tithes, also with %s (issue 228)', (_, first, second) => {
    const lines = [input(LINE_1, tithe.id, [[cash.id, first]]), input(LINE_2, tithe.id, [[treasurerNequi.id, second]])];

    expect(planDistribution(open, [], lines, catalogs)).toEqual({
      ok: false,
      errors: ['El reparto solo puede tener una línea de «Diezmo de diezmos»: quite la otra.'],
    });
  });

  it('takes the line of the tithe of tithes again once the one before was removed (issue 228)', () => {
    const stored = [line(LINE_1, tithe.id, [[cash.id, 144_000]])];

    const plan = planDistribution(open, stored, [input(LINE_2, tithe.id, [[cash.id, '144.000']])], catalogs);

    expect(plan.ok && plan.lines.map((kept) => kept.id)).toEqual([LINE_2]);
  });

  it('takes several lines of any other line item, such as one per person in Nómina', () => {
    const lines = [input(LINE_1, payroll.id, [[cash.id, '1.000']]), input(LINE_2, payroll.id, [[cash.id, '2.000']])];

    expect(planDistribution(open, [], lines, catalogs).ok).toBe(true);
  });

  it('reads the amounts, cleans the concept and gives a payment the ministry of its line item', () => {
    const plan = planDistribution(
      open,
      [],
      [
        input(LINE_1, rent.id, [[pastorNequi.id, '1.200.000']], {
          concept: '  Arriendo   del templo ',
        }),
        input(LINE_2, cabinet.id, [[cash.id, '']], { ministryId: praise.id }),
        input(LINE_3, sound.id, [[cash.id, '0']], {
          ministryId: administration.id,
        }),
      ],
      catalogs,
    );

    expect(plan).toEqual({
      ok: true,
      lines: [
        {
          id: LINE_1,
          lineItemId: rent.id,
          concept: 'Arriendo del templo',
          ministryId: administration.id,
          parts: [{ accountId: pastorNequi.id, amount: pesos(1_200_000) }],
        },
        {
          id: LINE_2,
          lineItemId: cabinet.id,
          concept: '',
          ministryId: null,
          parts: [{ accountId: cash.id, amount: 0n }],
        },
        {
          id: LINE_3,
          lineItemId: sound.id,
          concept: '',
          ministryId: administration.id,
          parts: [{ accountId: cash.id, amount: 0n }],
        },
      ],
      added: expect.any(Array),
      changed: [],
      removed: [],
    });
    expect(plan.ok && plan.added.map((added) => added.id)).toEqual([LINE_1, LINE_2, LINE_3]);
  });

  it('tells apart the lines added, changed and removed, and leaves out the ones that did not change', () => {
    const stored = [
      line(LINE_1, rent.id, [[cash.id, 1_200_000]], {
        concept: 'Arriendo',
        ministryId: administration.id,
      }),
      line(LINE_2, tithe.id, [[cash.id, 144_000]]),
    ];
    const plan = planDistribution(
      open,
      stored,
      [
        input(LINE_2, tithe.id, [[cash.id, '144.000']]),
        input(LINE_1, rent.id, [[pastorNequi.id, '1.200.000']], {
          concept: 'Arriendo',
          ministryId: administration.id,
        }),
      ],
      catalogs,
    );
    expect(plan).toMatchObject({
      ok: true,
      added: [],
      removed: [],
      changed: [
        {
          before: stored[0],
          after: {
            ...stored[0],
            parts: [{ accountId: pastorNequi.id, amount: pesos(1_200_000) }],
          },
        },
      ],
    });
    expect(plan.ok && plan.lines.map((kept) => kept.id)).toEqual([LINE_2, LINE_1]);

    const removed = planDistribution(
      open,
      stored,
      [
        input(LINE_3, payroll.id, [[cash.id, '400.000']], {
          concept: 'Tesorera',
        }),
      ],
      catalogs,
    );
    expect(removed).toMatchObject({
      ok: true,
      added: [{ id: LINE_3, concept: 'Tesorera' }],
      removed: stored,
      changed: [],
    });
  });

  it('keeps a line whose line item, account or ministry was deactivated since, but takes none of them anew', () => {
    const stored = [
      line(LINE_1, oldItem.id, [[closedEmpty.id, 10_000]], {
        concept: 'Viejo',
        ministryId: youth.id,
      }),
    ];
    const kept = planDistribution(
      open,
      stored,
      [
        input(LINE_1, oldItem.id, [[closedEmpty.id, '20.000']], {
          concept: 'Viejo',
          ministryId: youth.id,
        }),
      ],
      catalogs,
    );
    expect(kept).toMatchObject({
      ok: true,
      changed: [
        {
          after: {
            parts: [{ accountId: closedEmpty.id, amount: pesos(20_000) }],
          },
        },
      ],
    });

    expect(planDistribution(open, [], [input(LINE_2, oldItem.id, [[cash.id, '1']])], catalogs)).toEqual({
      ok: false,
      errors: ['El rubro «Viejo» está desactivado: elija otro.'],
    });
    expect(planDistribution(open, [], [input(LINE_2, rent.id, [[closedEmpty.id, '1']])], catalogs)).toEqual({
      ok: false,
      errors: ['La cuenta «Cuenta cerrada» está desactivada: elija otra.'],
    });
    expect(planDistribution(open, [], [input(LINE_2, rent.id, [[cash.id, '1']], { ministryId: youth.id })], catalogs)).toEqual({
      ok: false,
      errors: ['El ministerio «Jóvenes» está desactivado: elija otro.'],
    });
  });

  it('refuses with a clear error a line of another reconciliation', () => {
    expect(planDistribution(open, [], [input(LINE_1, rent.id, [[cash.id, '1']])], catalogs, new Set([LINE_1]))).toEqual({
      ok: false,
      errors: ['Una línea del reparto es de otra conciliación: recargue la página y vuelva a intentarlo.'],
    });
  });

  it('refuses what is not of the church or cannot be a line', () => {
    const refused = (lines: DistributionLineInput[]) => planDistribution(open, [], lines, catalogs);

    expect(refused([input(LINE_1, 'r-other-church', [[cash.id, '1']])])).toEqual({ ok: false, errors: ['El rubro no existe.'] });
    expect(refused([input(LINE_1, rent.id, [['a-other-church', '1']])])).toEqual({ ok: false, errors: ['La cuenta no existe.'] });
    expect(
      refused([
        input(LINE_1, rent.id, [[cash.id, '1']], {
          ministryId: 'm-other-church',
        }),
      ]),
    ).toEqual({
      ok: false,
      errors: ['El ministerio no existe.'],
    });
    expect(refused([input(LINE_1, rent.id, [])])).toEqual({
      ok: false,
      errors: ['Elija la cuenta de la línea «Arriendo».'],
    });
    expect(
      refused([
        input(LINE_1, rent.id, [
          [cash.id, '1'],
          [cash.id, '2'],
        ]),
      ]),
    ).toEqual({
      ok: false,
      errors: ['La línea «Arriendo» ya tiene una parte en Efectivo.'],
    });
    expect(refused([input(LINE_1, rent.id, [[cash.id, '12,5']])])).toEqual({
      ok: false,
      errors: ['Arriendo: el monto debe ser en pesos enteros, como 150.000.'],
    });
    expect(refused([input(LINE_1, rent.id, [[cash.id, '1']], { concept: 'x'.repeat(201) })])).toEqual({
      ok: false,
      errors: ['El concepto de la línea «Arriendo» debe tener como máximo 200 caracteres.'],
    });
    expect(refused([input('not-an-id', rent.id, [[cash.id, '1']])])).toEqual({
      ok: false,
      errors: ['La línea no existe.'],
    });
    expect(refused([input(LINE_1, rent.id, [[cash.id, '1']]), input(LINE_1, sound.id, [[cash.id, '1']])])).toEqual({
      ok: false,
      errors: ['La línea no existe.'],
    });
    const many = Array.from({ length: MAX_DISTRIBUTION_LINES + 1 }, (_, index) =>
      input(`0b6f6d3e-2a43-4d55-9f43-${String(index).padStart(12, '0')}`, rent.id, [[cash.id, '1']]),
    );
    expect(refused(many)).toEqual({
      ok: false,
      errors: [`El reparto no puede tener más de ${MAX_DISTRIBUTION_LINES} líneas.`],
    });
  });
});

describe('conceptMissing', () => {
  it('asks for the concept of a line of Otros gastos with money, and of no other', () => {
    expect(conceptMissing(line('l1', others.id, [[cash.id, 150_000]]), others)).toBe(true);
    expect(conceptMissing(line('l1', others.id, [[cash.id, 150_000]], { concept: 'Ayuda' }), others)).toBe(false);
    expect(conceptMissing(line('l1', others.id, [[cash.id, 0]]), others)).toBe(false);
    expect(conceptMissing(line('l1', rent.id, [[cash.id, 150_000]]), rent)).toBe(false);
  });
});

describe('distributionLineSnapshot', () => {
  it('keeps the line as the audit log shows it: its line item, concept, ministry, account and amount', () => {
    expect(
      distributionLineSnapshot(
        line('l1', rent.id, [[cash.id, 1_200_000]], {
          concept: 'Arriendo',
          ministryId: administration.id,
        }),
      ),
    ).toEqual({
      lineId: 'l1',
      lineItemId: rent.id,
      concept: 'Arriendo',
      ministryId: administration.id,
      accountId: cash.id,
      amount: '1200000.00',
    });
  });

  it('lists the parts of a divided line', () => {
    expect(
      distributionLineSnapshot(
        line('l1', payroll.id, [
          [cash.id, 1_800_000],
          [treasurerNequi.id, 1_200_000],
        ]),
      ),
    ).toEqual({
      lineId: 'l1',
      lineItemId: payroll.id,
      concept: '',
      ministryId: null,
      parts: [
        { accountId: cash.id, amount: '1800000.00' },
        { accountId: treasurerNequi.id, amount: '1200000.00' },
      ],
    });
  });
});

describe('distributionEntries: what the closing records (issue 165)', () => {
  const meeting = { meetingDate: '2026-12-16' };
  const plan = (lines: DistributionLine[], fundsNow: Fund[] = funds) => distributionEntries(lines, { funds: fundsNow, lineItems, accounts }, meeting);

  it('records each part of a payment as an expense of the fund General, with the ministry and the concept of its line', () => {
    const planned = plan([
      line('l-pastor', payroll.id, [
        [cash.id, 1_800_000],
        [treasurerNequi.id, 1_200_000],
      ], { concept: 'Pastor Samuel Ortiz', ministryId: praise.id }),
    ]);

    expect(planned).toEqual({
      ok: true,
      entries: [
        {
          type: 'EXPENSE',
          date: '2026-12-16',
          concept: 'Pastor Samuel Ortiz',
          amount: pesos(1_800_000),
          fundId: general.id,
          accountId: cash.id,
          toAccountId: null,
          toFundId: null,
          memberId: null,
          ministryId: praise.id,
          lineItemId: payroll.id,
          relatedParty: false,
          distributionLineId: 'l-pastor',
        },
        expect.objectContaining({ type: 'EXPENSE', amount: pesos(1_200_000), accountId: treasurerNequi.id, distributionLineId: 'l-pastor' }),
      ],
    });
  });

  it('records nothing when two lines of the tithe of tithes were saved, so it never moves twice (issue 228)', () => {
    expect(plan([line('l-dd', tithe.id, [[cash.id, 144_000]]), line('l-dd-2', tithe.id, [[cash.id, 144_000]])])).toEqual({
      ok: false,
      errors: ['El reparto solo puede tener una línea de «Diezmo de diezmos»: quite la otra.'],
    });
  });

  it('records each part of a transfer as a transfer from the fund General to the fund of its line item, in the account of the part', () => {
    const planned = plan([line('l-dd', tithe.id, [[treasurerNequi.id, 144_000]]), line('l-children', cabinet.id, [[cash.id, 150_000]])]);

    expect(planned).toEqual({
      ok: true,
      entries: [
        {
          type: 'FUND_TRANSFER',
          date: '2026-12-16',
          concept: 'Diezmo de diezmos',
          amount: pesos(144_000),
          fundId: general.id,
          toFundId: titheFund.id,
          accountId: treasurerNequi.id,
          toAccountId: null,
          memberId: null,
          ministryId: null,
          lineItemId: null,
          relatedParty: false,
          distributionLineId: 'l-dd',
        },
        expect.objectContaining({ type: 'FUND_TRANSFER', concept: 'Gabinete infantil', toFundId: children.id, accountId: cash.id }),
      ],
    });
  });

  it('names a payment without concept after its line item', () => {
    const planned = plan([line('l-rent', rent.id, [[pastorNequi.id, 1_200_000]], { ministryId: administration.id })]);

    expect(planned).toMatchObject({ ok: true, entries: [{ concept: 'Arriendo', lineItemId: rent.id, ministryId: administration.id }] });
  });

  it('creates nothing for a line or a part in zero', () => {
    const planned = plan([
      line('l-zero', rent.id, [[cash.id, 0]], { ministryId: administration.id }),
      line('l-half', payroll.id, [
        [cash.id, 0],
        [pastorNequi.id, 400_000],
      ], { concept: 'Tesorera', ministryId: administration.id }),
    ]);

    expect(planned).toMatchObject({ ok: true, entries: [{ accountId: pastorNequi.id, amount: pesos(400_000), distributionLineId: 'l-half' }] });
    expect(plan([])).toEqual({ ok: true, entries: [] });
  });

  it('asks for the concept of a line of Otros gastos with money, and lets one in zero go', () => {
    expect(plan([line('l-others', others.id, [[cash.id, 150_000]], { ministryId: administration.id })])).toEqual({
      ok: false,
      errors: ['Escriba el concepto de la línea de Otros gastos antes de cerrar: es obligatorio.'],
    });
    expect(plan([line('l-others', others.id, [[cash.id, 0]], { ministryId: administration.id })])).toEqual({ ok: true, entries: [] });
  });

  it('refuses a transfer to a fund deactivated since, unless the line is in zero', () => {
    const closedChildren = [general, titheFund, { ...children, active: false }];

    expect(plan([line('l-children', cabinet.id, [[cash.id, 150_000]])], closedChildren)).toEqual({
      ok: false,
      errors: ['La línea «Gabinete infantil» traslada al fondo «Gabinete infantil», que está desactivado: déjela en cero o quítela del reparto.'],
    });
    expect(plan([line('l-children', cabinet.id, [[cash.id, 0]])], closedChildren)).toEqual({ ok: true, entries: [] });
  });

  it('keeps a line whose line item or ministry was deactivated after it was saved', () => {
    const planned = plan([line('l-old', oldItem.id, [[cash.id, 10_000]], { ministryId: youth.id })]);

    expect(planned).toMatchObject({ ok: true, entries: [{ lineItemId: oldItem.id, ministryId: youth.id, accountId: cash.id }] });
  });

  it('refuses money out of an account deactivated since, a payment or a transfer, unless the part is in zero (issue 318)', () => {
    const refusal = { ok: false, errors: ['La cuenta «Cuenta cerrada» está desactivada. Reactívela para cambiar este movimiento.'] };
    const payment = (amount: number) => line('l-rent', rent.id, [[cash.id, 20_000], [closedEmpty.id, amount]], { ministryId: administration.id });

    expect(plan([payment(10_000)])).toEqual(refusal);
    expect(plan([line('l-children', cabinet.id, [[closedEmpty.id, 10_000]])])).toEqual(refusal);
    expect(plan([payment(0)])).toMatchObject({ ok: true, entries: [{ accountId: cash.id }] });
  });
});
