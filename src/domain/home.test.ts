import { describe, expect, it } from 'vitest';
import type { MoneyAccount } from './accounts';
import type { Outflow } from './fund-ledger';
import type { Fund } from './funds';
import { home, lastMeetingOf, recentMeetingsOf, type HomeInput, type LastMinutes } from './home';
import type { Entry } from './ledger';
import { OPENING_TITLE, planOpen, proposedTitle, type AccountDifference, type Reconciliation } from './reconciliation';

const fund = (id: string, name: string, kind: Fund['kind']): Fund => ({ id, name, kind, active: true, restricted: false });
const general = fund('f-gn', 'General', 'GENERAL');
const temple = fund('f-te', 'Protemplo', 'REGULAR');
const funds = [general, temple];

const moneyAccount = (id: string, name: string, extra: Partial<MoneyAccount> = {}): MoneyAccount => ({ id, name, kind: 'REGULAR', active: true, ...extra });
const accounts = [moneyAccount('a-ef', 'Efectivo', { kind: 'CASH' }), moneyAccount('a-ne', 'Nequi del tesorero')];

let sequence = 0;
const entry = (extra: Partial<Entry> = {}): Entry => ({
  id: `e-${++sequence}`,
  type: 'INCOME',
  date: '2026-12-15',
  concept: 'Movimiento de prueba',
  amount: 100n,
  fundId: general.id,
  incomeClass: 'OFFERING',
  accountId: 'a-ef',
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date(Date.UTC(2026, 11, 18, 15, 0, sequence)),
  reconciliationId: null,
  looseCashOfId: null,
  ...extra,
});

const pesos = (amount: number) => BigInt(amount) * 100n;
const tithe = (amount: number, extra: Partial<Entry> = {}) => entry({ incomeClass: 'TITHE', amount: pesos(amount), memberId: 'm-1', ...extra });
const offering = (amount: number, extra: Partial<Entry> = {}) => entry({ amount: pesos(amount), ...extra });

const reconciliation = (id: string, fortnight: string, meetingDate: string, extra: Partial<Reconciliation> = {}): Reconciliation => ({
  id,
  status: 'CLOSED',
  title: extra.opening ? OPENING_TITLE : proposedTitle(fortnight),
  fortnight,
  meetingDate,
  openedAt: new Date(`${meetingDate}T20:00:00Z`),
  closedAt: new Date(`${meetingDate}T22:00:00Z`),
  ...extra,
});

const openingOne = reconciliation('r-0', '2026-10-31', '2026-11-03', { opening: true });
const lastMeeting = reconciliation('r-1', '2026-12-15', '2026-12-20');

const input = (extra: Partial<HomeInput> = {}): HomeInput => ({
  today: '2026-12-22',
  funds,
  entries: [],
  reconciliations: [openingOne, lastMeeting],
  lastMinutes: null,
  recentMinutes: [],
  accounts,
  outflows: [],
  openings: [],
  ...extra,
});

describe('home: Para la próxima reunión (issue 182)', () => {
  it('adds up the pending tithes and offerings as the summary of the fortnight, net of reversals, and counts them', () => {
    const reversed = tithe(200_000, { reconciliationId: lastMeeting.id });
    const entries = [
      reversed,
      tithe(700_000),
      tithe(130_000, { anonymous: true, memberId: null }),
      tithe(350_000, { accountId: 'a-ne' }),
      offering(60_000),
      offering(40_000, { accountId: 'a-ne' }),
      entry({ type: 'REVERSAL', incomeClass: 'TITHE', amount: pesos(200_000), reversesId: reversed.id, reversedType: 'INCOME' }),
      entry({ fundId: temple.id, incomeClass: null, amount: pesos(90_000) }),
      entry({ type: 'EXPENSE', incomeClass: null, amount: pesos(15_000) }),
    ];

    expect(home(input({ entries })).nextMeeting.pending).toEqual({
      tithes: pesos(980_000),
      offerings: pesos(100_000),
      total: pesos(1_080_000),
      count: '3 diezmos y 2 ofrendas registrados, aún sin conciliar.',
    });
  });

  it('has the title a meeting held today would propose, even when that one is already closed', () => {
    const named = (today: string) => home(input({ today })).nextMeeting.title;

    expect(named('2026-12-22')).toBe('Quincena del 15-dic-2026');
    expect(named('2027-01-04')).toBe('Quincena del 31-dic-2026');
    expect(named('2027-01-17')).toBe('Quincena del 15-ene-2027');
  });

  it('has the title of the reconciliation opened that day (issue 194)', () => {
    const reconciliations = [openingOne, reconciliation('r-1', '2026-11-30', '2026-12-06')];
    const opened = planOpen(reconciliations, new Date('2026-12-10T15:00:00Z'));
    if (!opened.ok) throw new Error(opened.errors.join(' '));

    const { title, skippedWarning } = home(input({ today: '2026-12-10', reconciliations })).nextMeeting;

    expect(title).toBe('Quincena del 30-nov-2026');
    expect(title).toBe(opened.reconciliation.title);
    expect(skippedWarning).toBeNull();
  });

  it('warns of the fortnights left without a reconciliation', () => {
    const november = reconciliation('r-1', '2026-11-15', '2026-11-22');

    expect(home(input({ reconciliations: [openingOne, november] })).nextMeeting).toMatchObject({
      title: 'Quincena del 15-dic-2026',
      skippedWarning: 'Quedó sin conciliación la quincena del 30 de noviembre.',
    });
  });

  it('with a reconciliation open, says so and takes its title', () => {
    const open = reconciliation('r-2', '2026-12-31', '2027-01-04', { status: 'OPEN', closedAt: null });

    expect(home(input({ today: '2027-01-05', reconciliations: [openingOne, lastMeeting, open] })).nextMeeting).toMatchObject({
      title: 'Quincena del 31-dic-2026',
      skippedWarning: null,
      open: { id: 'r-2', label: 'Conciliación en curso: Quincena del 31-dic-2026' },
      nextStep: null,
    });
    expect(home(input()).nextMeeting.open).toBeNull();
  });

  it('calls each reconciliation by its saved title, not by its fortnight (issue 331)', () => {
    const closed = { ...lastMeeting, title: 'Reunión inventada' };
    const open = reconciliation('r-2', '2026-12-31', '2027-01-04', { status: 'OPEN', closedAt: null, title: 'Otra reunión' });
    const minutes = { ...closed, sheet: { summary, control: null } };

    const page = home(input({ reconciliations: [openingOne, closed, open], lastMinutes: minutes, recentMinutes: [minutes] }));

    expect(page.nextMeeting).toMatchObject({ title: 'Otra reunión', open: { label: 'Conciliación en curso: Otra reunión' } });
    expect(page.lastMeeting).toMatchObject({ title: 'Reunión inventada' });
    expect(page.trend!.bars).toMatchObject([{ label: '15 dic', title: 'Reunión inventada' }]);
  });

  it('the open one of the opening balances is called by what it holds', () => {
    const open = reconciliation('r-0', '2026-11-30', '2026-12-04', { status: 'OPEN', closedAt: null, opening: true });

    expect(home(input({ today: '2026-12-04', reconciliations: [open] })).nextMeeting.open).toEqual({
      id: 'r-0',
      label: 'Conciliación en curso: Saldos iniciales',
    });
  });

  it('with nothing pending of tithes or offerings has no figures, even with other entries pending', () => {
    const entries = [entry({ type: 'EXPENSE', incomeClass: null, amount: pesos(15_000) }), entry({ fundId: temple.id, incomeClass: null })];

    expect(home(input({ entries })).nextMeeting).toMatchObject({ pending: null, nextStep: null });
    expect(home(input()).nextMeeting.pending).toBeNull();
  });

  it('counts one tithe or only offerings in their own words', () => {
    const count = (entries: Entry[]) => home(input({ entries })).nextMeeting.pending?.count;

    expect(count([tithe(10_000), offering(5_000)])).toBe('1 diezmo y 1 ofrenda registrados, aún sin conciliar.');
    expect(count([tithe(10_000)])).toBe('1 diezmo registrado, aún sin conciliar.');
    expect(count([tithe(10_000), tithe(20_000)])).toBe('2 diezmos registrados, aún sin conciliar.');
    expect(count([offering(5_000)])).toBe('1 ofrenda registrada, aún sin conciliar.');
    expect(count([offering(5_000), offering(6_000)])).toBe('2 ofrendas registradas, aún sin conciliar.');
  });

  it('a pending reversal alone is not a tithe registered: it subtracts, without a count', () => {
    const reversed = tithe(200_000, { reconciliationId: lastMeeting.id });
    const reversal = entry({ type: 'REVERSAL', incomeClass: 'TITHE', amount: pesos(200_000), reversesId: reversed.id, reversedType: 'INCOME' });

    expect(home(input({ entries: [reversed, reversal] })).nextMeeting.pending).toEqual({
      tithes: pesos(-200_000),
      offerings: 0n,
      total: pesos(-200_000),
      count: null,
    });
  });

  it('a new church, with no meeting closed yet, is told the next step while nothing is pending', () => {
    const nextStep = 'Registre los diezmos de la quincena y haga el primer conteo.';

    expect(home(input({ reconciliations: [openingOne] })).nextMeeting).toMatchObject({ pending: null, nextStep });
    expect(home(input({ reconciliations: [] })).nextMeeting.nextStep).toBe(nextStep);
    expect(home(input({ reconciliations: [openingOne], entries: [tithe(10_000)] })).nextMeeting.nextStep).toBeNull();
  });
});

describe('home: Saldos (issue 183)', () => {
  const openingBalance = (amount: number, extra: Partial<Entry> = {}) =>
    entry({ type: 'OPENING_BALANCE', incomeClass: null, amount: pesos(amount), reconciliationId: openingOne.id, ...extra });
  const toFund = (toFundId: string, amount: number, extra: Partial<Entry> = {}) =>
    entry({ type: 'FUND_TRANSFER', incomeClass: null, toFundId, amount: pesos(amount), ...extra });
  const fundEntry = (fundId: string, amount: number): Outflow => ({
    id: `o-${++sequence}`,
    fundId,
    date: '2026-12-18',
    concept: 'Movimiento de prueba',
    amount: pesos(amount),
    recordedAt: new Date(Date.UTC(2026, 11, 18, 16, 0, sequence)),
  });
  const balances = (extra: Partial<HomeInput> = {}) => home(input(extra)).balances;

  it('the General holds what the book says, account by account: what went to a set-aside fund is no longer in it', () => {
    const entries = [
      tithe(500_000),
      offering(80_000, { accountId: 'a-ne' }),
      entry({ type: 'EXPENSE', incomeClass: null, amount: pesos(30_000) }),
      toFund(temple.id, 100_000),
      entry({ type: 'ACCOUNT_TRANSFER', incomeClass: null, toAccountId: 'a-ne', amount: pesos(50_000) }),
    ];

    expect(balances({ entries }).general).toEqual({
      total: pesos(450_000),
      byAccount: [
        { accountId: 'a-ef', name: 'Efectivo', balance: pesos(320_000) },
        { accountId: 'a-ne', name: 'Nequi del tesorero', balance: pesos(130_000) },
      ],
    });
  });

  it('lists every active account, also with nothing, and a deactivated one only while it holds money', () => {
    const withOthers = [
      ...accounts,
      moneyAccount('a-old', 'Nequi anterior', { active: false }),
      moneyAccount('a-left', 'Banco', { active: false }),
    ];

    expect(balances({ accounts: withOthers, entries: [offering(20_000, { accountId: 'a-left' })] }).general.byAccount).toEqual([
      { accountId: 'a-ef', name: 'Efectivo', balance: 0n },
      { accountId: 'a-ne', name: 'Nequi del tesorero', balance: 0n },
      { accountId: 'a-left', name: 'Banco', balance: pesos(20_000) },
    ]);
  });

  it('has each active set-aside fund, also at zero, in the order of the screen Fondos', () => {
    const titheOfTithes = fund('f-dd', 'Diezmo de diezmos', 'TITHE_OF_TITHES');
    const children = fund('f-ni', 'Gabinete infantil', 'REGULAR');
    const closedOne = { ...fund('f-ob', 'Obra social', 'REGULAR'), active: false };
    const retired = { ...fund('f-re', 'Diezmos', 'RETIRED'), active: false };

    const result = balances({
      funds: [general, temple, closedOne, retired, children, titheOfTithes],
      entries: [toFund(temple.id, 100_000), toFund(titheOfTithes.id, 40_000)],
      openings: [fundEntry(temple.id, 25_000)],
      outflows: [fundEntry(temple.id, 60_000)],
    });

    expect(result.funds).toEqual([
      { id: titheOfTithes.id, name: 'Diezmo de diezmos', balance: pesos(40_000) },
      { id: children.id, name: 'Gabinete infantil', balance: 0n },
      { id: temple.id, name: 'Protemplo', balance: pesos(65_000) },
    ]);
  });

  const started = {
    reconciliations: [openingOne],
    entries: [openingBalance(1_250_000), openingBalance(300_000, { accountId: 'a-ne' })],
    openings: [fundEntry(temple.id, 95_000)],
  };

  it('a new church shows the balances it started with, and says so', () => {
    const result = balances(started);

    expect(result.general.total).toBe(pesos(1_550_000));
    expect(result.funds).toEqual([{ id: temple.id, name: 'Protemplo', balance: pesos(95_000) }]);
    expect(result.openingNote).toBe('Con los saldos iniciales que cargó.');
  });

  it('says it while the opening reconciliation is still open', () => {
    const open = { ...openingOne, status: 'OPEN' as const, closedAt: null };

    expect(balances({ ...started, reconciliations: [open] }).openingNote).toBe('Con los saldos iniciales que cargó.');
  });

  it('stops saying it once anything else moves the money, or a meeting is closed', () => {
    expect(balances({ ...started, entries: [...started.entries, tithe(10_000)] }).openingNote).toBeNull();
    expect(balances({ ...started, outflows: [fundEntry(temple.id, 5_000)] }).openingNote).toBeNull();
    expect(balances({ ...started, reconciliations: [openingOne, lastMeeting] }).openingNote).toBeNull();
  });

  it('does not speak of opening balances when none were loaded', () => {
    expect(balances({ reconciliations: [] }).openingNote).toBeNull();
  });
});

const summary = {
  tithes: pesos(1_440_000),
  offerings: pesos(881_000),
  fortnight: pesos(2_321_000),
  previous: pesos(4_966_500),
  total: pesos(7_287_500),
  distributed: pesos(5_474_000),
  left: pesos(1_813_500),
};

const account = (accountId: string, name: string, difference: number | null, note: string | null = null): AccountDifference => ({
  accountId,
  name,
  kind: accountId === 'a-ef' ? 'CASH' : 'REGULAR',
  active: true,
  expected: pesos(500_000),
  real: difference === null ? null : pesos(500_000 + difference),
  difference: difference === null ? null : pesos(difference),
  note,
});

const minutes = (accounts: AccountDifference[]): LastMinutes => ({
  id: lastMeeting.id,
  title: lastMeeting.title,
  fortnight: lastMeeting.fortnight,
  meetingDate: lastMeeting.meetingDate,
  sheet: { summary, control: { accounts, countedCash: null } },
});

describe('home: Última reunión (issue 184)', () => {
  it('shows the last meeting as the sheet: its title, its day and the summary of its minutes', () => {
    expect(home(input({ lastMinutes: minutes([account('a-ef', 'Efectivo', 0)]) })).lastMeeting).toEqual({
      reconciliationId: 'r-1',
      title: 'Quincena del 15-dic-2026',
      meeting: 'Reunión del 20-dic-2026',
      summary,
      differences: [],
    });
  });

  it('keeps only the accounts that did not square, in their order, with what is missing or extra and the note', () => {
    const lastMinutes = minutes([
      account('a-ef', 'Efectivo', -20_000, 'Se dio vuelto de más.'),
      account('a-ne', 'Nequi del tesorero', 0, 'Todo en orden'),
      account('a-np', 'Nequi del pastor', 5_000),
      account('a-nn', 'Nequi nuevo', null),
    ]);

    expect(home(input({ lastMinutes })).lastMeeting?.differences).toEqual([
      { accountId: 'a-ef', account: 'Efectivo', difference: 'Falta $20.000', note: 'Se dio vuelto de más.' },
      { accountId: 'a-np', account: 'Nequi del pastor', difference: 'Sobra $5.000', note: null },
    ]);
  });

  it('squares when nothing differs or the real money was not noted', () => {
    const lastMinutes = minutes([account('a-ef', 'Efectivo', null), account('a-ne', 'Nequi del tesorero', 0)]);

    expect(home(input({ lastMinutes })).lastMeeting?.differences).toEqual([]);
  });

  it('a new church has no last meeting', () => {
    expect(home(input({ reconciliations: [openingOne] })).lastMeeting).toBeNull();
  });

  it('the last meeting is the last one closed, never the open one nor that of the opening balances', () => {
    const earlier = reconciliation('r-a', '2026-11-30', '2026-12-06');
    const open = reconciliation('r-2', '2026-12-31', '2027-01-04', { status: 'OPEN', closedAt: null });

    expect(lastMeetingOf([lastMeeting, open, earlier, openingOne])).toBe(lastMeeting);
    expect(lastMeetingOf([openingOne, open])).toBeNull();
    expect(lastMeetingOf([])).toBeNull();
  });
});

describe('home: Tendencia (issue 185)', () => {
  const meeting = (n: number, fortnight: string, tithes: number, offerings: number) => {
    const closed = reconciliation(`r-t${n}`, fortnight, '2026-12-20', { closedAt: new Date(Date.UTC(2026, 0, n, 22)) });
    const minutes: LastMinutes = {
      id: closed.id,
      title: closed.title,
      fortnight,
      meetingDate: closed.meetingDate,
      sheet: { summary: { ...summary, tithes: pesos(tithes), offerings: pesos(offerings), fortnight: pesos(tithes + offerings) }, control: null },
    };
    return { closed, minutes };
  };
  const trendOf = (meetings: ReturnType<typeof meeting>[], extra: Partial<HomeInput> = {}) =>
    home(
      input({
        reconciliations: [openingOne, ...meetings.map(({ closed }) => closed)],
        recentMinutes: meetings.map(({ minutes }) => minutes),
        ...extra,
      }),
    ).trend;

  it('has no trend in a church with no closed meeting, the opening balances apart', () => {
    expect(home(input({ reconciliations: [openingOne] })).trend).toBeNull();
    expect(home(input({ reconciliations: [] })).trend).toBeNull();
  });

  it('draws one bar per closed meeting, oldest first, labelled with its fortnight and with tithes and offerings apart', () => {
    const trend = trendOf([meeting(1, '2026-11-15', 800_000, 200_000), meeting(2, '2026-11-30', 650_000, 150_000)]);

    expect(trend?.bars).toEqual([
      { reconciliationId: 'r-t1', label: '15 nov', title: 'Quincena del 15-nov-2026', tithes: pesos(800_000), offerings: pesos(200_000), total: pesos(1_000_000) },
      { reconciliationId: 'r-t2', label: '30 nov', title: 'Quincena del 30-nov-2026', tithes: pesos(650_000), offerings: pesos(150_000), total: pesos(800_000) },
    ]);
  });

  it('keeps only the last 6 closed, even when there are more', () => {
    const fortnights = ['2026-09-30', '2026-10-15', '2026-10-31', '2026-11-15', '2026-11-30', '2026-12-15', '2026-12-31'];
    const meetings = fortnights.map((fortnight, index) => meeting(index + 1, fortnight, 100_000 * (index + 1), 10_000));

    expect(trendOf(meetings)?.bars.map((bar) => bar.reconciliationId)).toEqual(['r-t2', 'r-t3', 'r-t4', 'r-t5', 'r-t6', 'r-t7']);
  });

  it('leaves no gap for a skipped fortnight: the bars are the meetings that were held', () => {
    const trend = trendOf([meeting(1, '2026-11-15', 100_000, 0), meeting(2, '2026-12-31', 300_000, 0)]);

    expect(trend?.bars.map((bar) => bar.label)).toEqual(['15 nov', '31 dic']);
  });

  it('never counts the opening balances, the open reconciliation, nor a closed one without minutes', () => {
    const closed = meeting(1, '2026-12-15', 100_000, 20_000);
    const open = reconciliation('r-open', '2026-12-31', '2027-01-04', { status: 'OPEN', closedAt: null });

    const trend = home(
      input({ reconciliations: [openingOne, closed.closed, open], recentMinutes: [closed.minutes] }),
    ).trend;

    expect(trend?.bars.map((bar) => bar.reconciliationId)).toEqual(['r-t1']);
  });

  it('picks the reconciliations whose minutes the home page loads: the last 6 closed, latest first, never the opening one', () => {
    const closed = [1, 2, 3, 4, 5, 6, 7].map((n) => meeting(n, '2026-12-15', 0, 0).closed);

    expect(recentMeetingsOf([openingOne, ...closed]).map(({ id }) => id)).toEqual(['r-t7', 'r-t6', 'r-t5', 'r-t4', 'r-t3', 'r-t2']);
    expect(recentMeetingsOf([openingOne])).toEqual([]);
  });
});
