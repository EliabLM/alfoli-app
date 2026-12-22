import { describe, expect, it } from 'vitest';
import type { MoneyAccount } from './accounts';
import type { CatalogItem } from './catalog';
import {
  availableMoney,
  distributionSheet,
  distributionTemplate,
  generalBalances,
  openDistribution,
  type DistributionBase,
  type DistributionCatalogs,
  type DistributionLine,
  type DistributionLineInput,
} from './distribution';
import type { Fund } from './funds';
import type { Entry } from './ledger';
import type { LineItem } from './line-items';
import type { Member } from './members';
import { proposedTitle, type ChurchPerson } from './reconciliation';
import { titheProposal } from './tithe-of-tithes';
import { unsentEntries, type Unsent } from './unsent';
import {
  keepLastPart,
  meetingCopy,
  meetingWithUnsent,
  overwrittenText,
  partKey,
  planMeetingPart,
  type MeetingPart,
  type OpenCopy,
  type UnsentMeeting,
} from './unsent-meeting';

const general: Fund = { id: 'f-gn', name: 'General', kind: 'GENERAL', active: true, restricted: false };
const titheFund: Fund = { id: 'f-dd', name: 'Diezmo de diezmos', kind: 'TITHE_OF_TITHES', active: true, restricted: false };
const funds = [general, titheFund];
const accounts: MoneyAccount[] = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true },
  { id: 'a-ne', name: 'Nequi del tesorero', kind: 'REGULAR', active: true },
];
const members: Member[] = [{ id: 'm-1', name: 'Familia Prueba Uno', type: 'FAMILY', active: true }];
const people: ChurchPerson[] = [{ userId: 'u-te', name: 'Tesorera Inventada', role: 'TREASURER' }];

const ministries: CatalogItem[] = [{ id: 'mi-ad', name: 'Administración', active: true, protected: true, kind: 'ADMINISTRATION' }];
const lineItem = (id: string, name: string, extra: Partial<LineItem> = {}): LineItem => ({
  id,
  name,
  active: true,
  kind: 'REGULAR',
  protected: false,
  type: 'PAYMENT',
  ministryId: 'mi-ad',
  toFundId: null,
  ...extra,
});
const lineItems: LineItem[] = [
  lineItem('r-dd', 'Diezmo de diezmos', { kind: 'TITHE_OF_TITHES', type: 'TRANSFER', ministryId: null, toFundId: titheFund.id, protected: true }),
  lineItem('r-rent', 'Arriendo'),
  lineItem('r-others', 'Otros gastos', { kind: 'OTHER_EXPENSES', protected: true }),
];
const catalogs: DistributionCatalogs = { lineItems, accounts, ministries };

let sequence = 0;
const saved = (extra: Partial<Entry> = {}): Entry => ({
  id: `e-${String(++sequence).padStart(3, '0')}`,
  type: 'INCOME',
  date: '2026-12-15',
  concept: 'Ofrenda',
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
  recordedAt: new Date(Date.UTC(2026, 11, 15, 15, 0, sequence)),
  reconciliationId: null,
  ...extra,
});

const entries: Entry[] = [
  saved({ type: 'OPENING_BALANCE', concept: 'Saldo inicial', incomeClass: null, amount: 50_000_000n, date: '2026-11-01', reconciliationId: 'r-1' }),
  saved({ incomeClass: 'TITHE', concept: 'Diezmo', memberId: 'm-1', amount: 30_000_000n, accountId: 'a-ne' }),
  saved({ type: 'EXPENSE', incomeClass: null, concept: 'Refrigerio', amount: 9_000_000n, accountId: 'a-ne' }),
];

const lastClosed = { title: proposedTitle('2026-11-30'), opening: false };

const open: OpenCopy = {
  id: '11111111-1111-4111-8111-111111111111',
  status: 'OPEN',
  title: proposedTitle('2026-12-15'),
  fortnight: '2026-12-15',
  meetingDate: '2026-12-20',
  openedAt: new Date('2026-12-20T13:00:00Z'),
  closedAt: null,
  opening: false,
  generalFundOnly: true,
  attendeeIds: [],
  counted: null,
  noted: {},
};

const ids = () => {
  let next = 0;
  return () => `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`;
};

const base: DistributionBase = {
  saved: false,
  fromPrevious: false,
  lineItems: lineItems.map((item) => ({ ...item, toFundName: item.toFundId ? titheFund.name : null })),
  ministries,
  accounts,
};

const templateOf = (all: readonly Entry[]) => distributionTemplate(null, catalogs, ids(), titheProposal(all).proposal);

const viewOf = (distribution: DistributionBase & { lines?: DistributionLine[] }, all: readonly Entry[]) =>
  openDistribution(distribution, distribution.lines ?? templateOf(all), generalBalances(funds, all), all);

const copyOf = (openCopy: OpenCopy | null, distribution: Partial<DistributionBase> & { lines?: DistributionLine[] } = {}) =>
  meetingCopy({ entries, funds, accounts, members, people, open: openCopy, lastClosed, distribution: viewOf({ ...base, ...distribution }, entries) });

const income = (submissionId: string, input: Partial<Extract<Unsent, { kind: 'INCOME' }>['input']>): Unsent => ({
  kind: 'INCOME',
  submissionId,
  deviceAt: new Date(Date.UTC(2026, 11, 20, 14, 40)),
  appVersion: 'build-1',
  input: { date: '2026-12-20', concept: '', amount: '', fundId: general.id, accountId: 'a-ef', ...input },
});

const sent = unsentEntries({ funds, accounts, members }, [
  income('00000000-0000-4000-8000-0000000000a1', { incomeClass: 'TITHE', memberId: 'm-1', amount: '120.000' }),
  income('00000000-0000-4000-8000-0000000000a2', { incomeClass: 'OFFERING', amount: '412.000', accountId: 'a-ne' }),
]);

const copyAt = new Date('2026-12-20T13:30:00Z');

let part = 0;
const unsentPart = (input: MeetingPart, reconciliationId = open.id): UnsentMeeting => ({
  kind: 'MEETING',
  submissionId: `00000000-0000-4000-9000-${String(++part).padStart(12, '0')}`,
  deviceAt: new Date(Date.UTC(2026, 11, 20, 14, 50, part)),
  appVersion: 'build-1',
  input: { ...input, reconciliationId, copyAt },
});

const lineInput = (id: string, lineItemId: string, parts: [string, string][], concept = ''): DistributionLineInput => ({
  id,
  lineItemId,
  concept,
  ministryId: lineItemId === 'r-rent' ? 'mi-ad' : null,
  parts: parts.map(([accountId, amount]) => ({ accountId, amount })),
});

const DD = '33333333-3333-4333-8333-333333333331';
const RENT = '33333333-3333-4333-8333-333333333332';

describe('the distribution of the open reconciliation laid over the Copia guardada (issue 444)', () => {
  it('gives every figure the server gives with the same entries already saved, tithe proposal included', () => {
    const all = [...entries, ...sent];

    const { open: view } = meetingWithUnsent(copyOf(open), sent, []);

    expect(view?.distribution).toEqual(viewOf(base, all));
    expect(view?.distribution?.tithes).toBe(42_000_000n);
    expect(view?.distribution?.titheProposal).toBe(4_200_000n);
  });

  it('puts the new proposal on the tithe of tithes line while the distribution is still the template', () => {
    const { open: view } = meetingWithUnsent(copyOf(open), sent, []);

    const tithe = view?.distribution?.lines.find((line) => line.lineItemId === 'r-dd');
    expect(tithe?.parts).toEqual([{ accountId: 'a-ef', amount: 4_200_000n }]);
  });

  it('keeps the lines already saved on the server and only moves the proposal', () => {
    const lines: DistributionLine[] = [{ id: DD, lineItemId: 'r-dd', concept: '', ministryId: null, parts: [{ accountId: 'a-ef', amount: 1_000_000n }] }];

    const { open: view } = meetingWithUnsent(copyOf(open, { saved: true, lines }), sent, []);

    expect(view?.distribution).toMatchObject({ saved: true, lines, titheProposal: 4_200_000n });
  });

  it('shows what the copy had when nothing is unsent, and nothing is marked', () => {
    const { open: view, marks } = meetingWithUnsent(copyOf(open), [], []);

    expect(view?.distribution).toEqual(viewOf(base, entries));
    expect(marks).toMatchObject({ distribution: false, tithes: 0n });
  });

  it('takes the unsent distribution over the lines of the copy, cleaned like the server would', () => {
    const lines = [lineInput(DD, 'r-dd', [['a-ef', '42.000']]), lineInput(RENT, 'r-rent', [['a-ne', '300.000']], '  Arriendo   del   templo ')];

    const { open: view, marks } = meetingWithUnsent(copyOf(open), sent, [unsentPart({ part: 'DISTRIBUTION', lines })]);

    expect(view?.distribution?.lines).toEqual([
      { id: DD, lineItemId: 'r-dd', concept: '', ministryId: null, parts: [{ accountId: 'a-ef', amount: 4_200_000n }] },
      { id: RENT, lineItemId: 'r-rent', concept: 'Arriendo del templo', ministryId: 'mi-ad', parts: [{ accountId: 'a-ne', amount: 30_000_000n }] },
    ]);
    expect(marks.distribution).toBe(true);
  });

  it('says how much the unsent tithes add to the proposal', () => {
    const { marks } = meetingWithUnsent(copyOf(open), sent, []);

    expect(marks.tithes).toBe(12_000_000n);
  });

  it('leaves what is left per account and the overdraft as the server would give with the unsent entries saved', () => {
    const lines = [lineInput(DD, 'r-dd', [['a-ef', '42.000']]), lineInput(RENT, 'r-rent', [['a-ne', '9.000.000']])];
    const all = [...entries, ...sent];
    const expected = distributionSheet(availableMoney(funds, all, accounts, []), [
      { parts: [{ accountId: 'a-ef', amount: 4_200_000n }] },
      { parts: [{ accountId: 'a-ne', amount: 900_000_000n }] },
    ]);

    const { open: view } = meetingWithUnsent(copyOf(open), sent, [unsentPart({ part: 'DISTRIBUTION', lines })]);
    const sheet = distributionSheet(view!.distribution!.available, view!.distribution!.lines);

    expect(sheet).toEqual(expected);
    expect(sheet.accounts.find((account) => account.accountId === 'a-ef')?.left).toBe(57_800_000n);
    expect(sheet.overdrafts).toEqual([{ accountId: 'a-ne', missing: 837_800_000n, message: expect.stringContaining('Faltan') }]);
  });

  it('counts the accounts the lines use, even a deactivated one they already had', () => {
    const closed: MoneyAccount = { id: 'a-old', name: 'Cuenta cerrada', kind: 'REGULAR', active: false };
    const kept: DistributionLine = { id: RENT, lineItemId: 'r-rent', concept: '', ministryId: 'mi-ad', parts: [{ accountId: 'a-old', amount: 0n }] };
    const withClosed = meetingCopy({
      entries,
      funds,
      accounts: [...accounts, closed],
      members,
      people,
      open,
      lastClosed,
      distribution: openDistribution({ ...base, saved: true, accounts: [...accounts, closed] }, [kept], generalBalances(funds, entries), entries),
    });
    const lines = [lineInput(RENT, 'r-rent', [['a-old', '0']], 'Con nota')];

    const { open: view } = meetingWithUnsent(withClosed, [], [unsentPart({ part: 'DISTRIBUTION', lines })]);

    expect(view?.distribution?.lines[0].concept).toBe('Con nota');
    expect(view?.distribution?.available.map((money) => money.accountId)).toEqual(['a-ef', 'a-ne', 'a-old']);
  });

  it('ignores the distribution part of another reconciliation, like one already closed', () => {
    const other = unsentPart({ part: 'DISTRIBUTION', lines: [lineInput(RENT, 'r-rent', [['a-ef', '1.000']])] }, '44444444-4444-4444-8444-444444444444');

    const { open: view, marks } = meetingWithUnsent(copyOf(open), [], [other]);

    expect(view?.distribution).toEqual(viewOf(base, entries));
    expect(marks.distribution).toBe(false);
  });

  it('falls back to the lines of the copy when the part no longer fits, instead of breaking the screen', () => {
    const broken = unsentPart({ part: 'DISTRIBUTION', lines: [lineInput(RENT, 'r-gone', [['a-ef', '1.000']])] });

    const { open: view } = meetingWithUnsent(copyOf(open), [], [broken]);

    expect(view?.distribution?.lines).toEqual(viewOf(base, entries).lines);
  });

  it('is there too when the reconciliation was opened on the device', () => {
    const id = '22222222-2222-4222-8222-222222222222';
    const opened = unsentPart({ part: 'OPEN', title: '' }, id);
    const lines = [lineInput(RENT, 'r-rent', [['a-ef', '50.000']])];

    const { open: view } = meetingWithUnsent(copyOf(null), sent, [opened, unsentPart({ part: 'DISTRIBUTION', lines }, id)]);

    expect(view?.distribution?.lines).toEqual([{ id: RENT, lineItemId: 'r-rent', concept: '', ministryId: 'mi-ad', parts: [{ accountId: 'a-ef', amount: 5_000_000n }] }]);
    expect(view?.distribution?.titheProposal).toBe(4_200_000n);
  });

  it('has none for the reconciliation of the opening balances', () => {
    const { open: view } = meetingWithUnsent(copyOf({ ...open, opening: true }), sent, []);

    expect(view?.distribution).toBeNull();
  });
});

describe('a distribution noted without connection', () => {
  const now = new Date('2026-12-20T15:00:00Z');
  const view = () => meetingWithUnsent(copyOf(open), [], []).open;
  const part = (lines: DistributionLineInput[]): MeetingPart => ({ part: 'DISTRIBUTION', lines });

  it('is refused for the reasons the server would give', () => {
    expect(planMeetingPart(copyOf(open), view(), part([lineInput(RENT, 'r-gone', [['a-ef', '1.000']])]), now)).toEqual({ ok: false, errors: ['El rubro no existe.'] });
    expect(planMeetingPart(copyOf(open), view(), part([lineInput(RENT, 'r-rent', [['a-xx', '1.000']])]), now)).toEqual({ ok: false, errors: ['La cuenta no existe.'] });
    expect(planMeetingPart(copyOf(open), view(), part([lineInput(RENT, 'r-rent', [])]), now)).toEqual({ ok: false, errors: ['Elija la cuenta de la línea «Arriendo».'] });
    expect(planMeetingPart(copyOf(open), view(), part([lineInput('no-es-uuid', 'r-rent', [['a-ef', '1.000']])]), now)).toEqual({ ok: false, errors: ['La línea no existe.'] });
    expect(planMeetingPart(copyOf(null), null, part([]), now)).toEqual({ ok: false, errors: ['No hay una conciliación abierta.'] });
  });

  it('is taken when the server would take it', () => {
    expect(planMeetingPart(copyOf(open), view(), part([lineInput(RENT, 'r-rent', [['a-ef', '1.000']])]), now)).toEqual({ ok: true });
    expect(planMeetingPart(copyOf(open), view(), part([]), now)).toEqual({ ok: true });
  });

  it('is refused for the opening balances, which have no distribution', () => {
    const opening = meetingWithUnsent(copyOf({ ...open, opening: true }), [], []).open;

    expect(planMeetingPart(copyOf({ ...open, opening: true }), opening, part([]), now)).toEqual({
      ok: false,
      errors: ['La conciliación de los saldos iniciales no tiene reparto.'],
    });
  });

  it('replaces the earlier unsent distribution of the same reconciliation, and only that one', () => {
    const first = unsentPart(part([lineInput(RENT, 'r-rent', [['a-ef', '1.000']])]));
    const counted = unsentPart({ part: 'COUNTED_CASH', amount: '1.000' });
    const again = unsentPart(part([lineInput(RENT, 'r-rent', [['a-ef', '2.000']])]));
    const elsewhere = unsentPart(part([]), '44444444-4444-4444-8444-444444444444');

    expect(keepLastPart<UnsentMeeting>([first, counted, elsewhere], again)).toEqual([counted, elsewhere, again]);
    expect(partKey(first.input)).toBe(partKey(again.input));
    expect(partKey(first.input)).not.toBe(partKey(elsewhere.input));
    expect(partKey(first.input)).not.toBe(partKey(counted.input));
  });
});

describe('a distribution that stepped on a change from another device', () => {
  it('says when the other change was made and that it is in the Bitácora, as the design does', () => {
    expect(overwrittenText({ part: 'DISTRIBUTION', changedAt: new Date('2026-12-20T15:05:00Z'), before: '3 líneas, $338.000', after: '2 líneas, $300.000' })).toBe(
      'El reparto que envió pisó uno hecho desde otro dispositivo a las 10:05 a. m. Quedó el suyo; el anterior está en la Bitácora.',
    );
  });
});
