import { describe, expect, it } from 'vitest';
import type { MoneyAccount } from './accounts';
import { countedCashCheck } from './count';
import { fortnightSummary } from './fortnight-summary';
import type { Fund } from './funds';
import type { Entry } from './ledger';
import { ledgerSummary } from './ledger-summary';
import type { Member } from './members';
import { accountDifferences, comparedFund, pendingEntries, proposedTitle, type ChurchPerson } from './reconciliation';
import { unsentEntries, type Unsent } from './unsent';
import {
  closeBlock,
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
const temple: Fund = { id: 'f-te', name: 'Protemplo', kind: 'REGULAR', active: true, restricted: false };
const funds = [general, temple];
const accounts: MoneyAccount[] = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true },
  { id: 'a-ne', name: 'Nequi del tesorero', kind: 'REGULAR', active: true },
];
const members: Member[] = [{ id: 'm-1', name: 'Familia Prueba Uno', type: 'FAMILY', active: true }];
const people: ChurchPerson[] = [
  { userId: 'u-te', name: 'Tesorera Inventada', role: 'TREASURER' },
  { userId: 'u-pa', name: 'Pastor Inventado', role: 'PASTOR' },
];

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
  saved({ incomeClass: 'TITHE', concept: 'Diezmo', memberId: 'm-1', amount: 30_000_000n, date: '2026-12-01', reconciliationId: 'r-1' }),
  saved({ incomeClass: 'TITHE', concept: 'Diezmo', memberId: 'm-1', amount: 12_000_000n, date: '2026-12-13', accountId: 'a-ne' }),
  saved({ type: 'EXPENSE', incomeClass: null, concept: 'Refrigerio', amount: 9_000_000n, accountId: 'a-ne', date: '2026-12-14' }),
  saved({ date: '2026-12-20', amount: 4_000_000n }),
  saved({ date: '2026-12-20', amount: 2_000_000n, fundId: temple.id, incomeClass: null, concept: 'Rifa' }),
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
  attendeeIds: ['u-te'],
  counted: 3_000_000n,
  noted: { 'a-ne': { amount: 1_000_000n, note: null } },
};

const copyOf = (openCopy: OpenCopy | null) => meetingCopy({ entries, funds, accounts, members, people, open: openCopy, lastClosed });

const income = (submissionId: string, input: Partial<Extract<Unsent, { kind: 'INCOME' }>['input']>): Unsent => ({
  kind: 'INCOME',
  submissionId,
  deviceAt: new Date(Date.UTC(2026, 11, 20, 14, 40)),
  appVersion: 'build-1',
  input: { date: '2026-12-20', concept: '', amount: '', fundId: general.id, accountId: 'a-ef', ...input },
});

const sent = unsentEntries({ funds, accounts, members }, [
  income('00000000-0000-4000-8000-000000000001', { incomeClass: 'TITHE', memberId: 'm-1', amount: '120.000' }),
  income('00000000-0000-4000-8000-000000000002', { incomeClass: 'OFFERING', amount: '412.000', accountId: 'a-ne' }),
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

describe('the open reconciliation laid over the Copia guardada', () => {
  it('gives every figure of the meeting the server gives with the same entries already saved', () => {
    const all = [...entries, ...sent];
    const parts = [unsentPart({ part: 'COUNTED_CASH', amount: '2.158.000' }), unsentPart({ part: 'REAL_MONEY', accountId: 'a-ef', amount: '95.000', note: '' })];
    const noted = { ...open.noted, 'a-ef': { amount: 9_500_000n, note: null } };

    const { open: view } = meetingWithUnsent(copyOf(open), sent, parts);

    expect(view?.pending).toEqual(pendingEntries(all));
    expect(view?.ledgerSummary).toEqual(ledgerSummary(funds, members, all, accounts));
    expect(view?.countedCash).toEqual(countedCashCheck(funds, pendingEntries(all), 215_800_000n, accounts));
    expect(view?.summary).toEqual(fortnightSummary(funds, all, lastClosed));
    expect(view?.differences).toEqual(accountDifferences(all, accounts, noted, comparedFund(open, funds)));
  });

  it('shows what the copy had when nothing is unsent', () => {
    const { open: view, marks } = meetingWithUnsent(copyOf(open), [], []);

    expect(view).toMatchObject({ id: open.id, title: open.title, attendeeIds: ['u-te'] });
    expect(view?.countedCash.counted).toBe(3_000_000n);
    expect(view?.differences).toEqual(accountDifferences(entries, accounts, open.noted, general.id));
    expect(marks).toEqual({ opened: false, title: false, attendees: false, countedCash: false, realMoney: [], distribution: false, income: 0n, expense: 0n, tithes: 0n });
  });

  it('takes each unsent part over the copy and marks it, with what the unsent entries add', () => {
    const parts = [
      unsentPart({ part: 'TITLE', title: 'Reunión del domingo' }),
      unsentPart({ part: 'ATTENDEES', attendeeIds: ['u-te', 'u-pa'] }),
      unsentPart({ part: 'REAL_MONEY', accountId: 'a-ne', amount: '50.000', note: 'Contado' }),
    ];

    const { open: view, marks } = meetingWithUnsent(copyOf(open), sent, parts);

    expect(view).toMatchObject({ title: 'Reunión del domingo', attendeeIds: ['u-te', 'u-pa'] });
    expect(view?.differences.find((line) => line.accountId === 'a-ne')).toMatchObject({ real: 5_000_000n, note: 'Contado' });
    expect(marks).toEqual({ opened: false, title: true, attendees: true, countedCash: false, realMoney: ['a-ne'], distribution: false, income: 53_200_000n, expense: 0n, tithes: 12_000_000n });
  });

  it('opens it on the device when the copy has none, with the title and fortnight the server would give', () => {
    const id = '22222222-2222-4222-8222-222222222222';
    const opened = unsentPart({ part: 'OPEN', title: '' }, id);
    const counted = unsentPart({ part: 'COUNTED_CASH', amount: '160.000' }, id);

    const { open: view, marks } = meetingWithUnsent(copyOf(null), sent, [opened, counted]);

    expect(view).toMatchObject({ id, status: 'OPEN', title: proposedTitle('2026-12-15'), fortnight: '2026-12-15', meetingDate: '2026-12-20', attendeeIds: [] });
    expect(view?.countedCash.counted).toBe(16_000_000n);
    expect(view?.differences).toEqual(accountDifferences([...entries, ...sent], accounts, {}, general.id));
    expect(marks.opened).toBe(true);
  });

  it('leaves out the parts of another reconciliation, like one already closed', () => {
    const other = unsentPart({ part: 'COUNTED_CASH', amount: '1.000' }, '33333333-3333-4333-8333-333333333333');

    const { open: view, marks } = meetingWithUnsent(copyOf(open), [], [other]);

    expect(view?.countedCash.counted).toBe(3_000_000n);
    expect(marks.countedCash).toBe(false);
  });

  it('has no open reconciliation when the copy has none and nothing opened it', () => {
    expect(meetingWithUnsent(copyOf(null), sent, []).open).toBeNull();
  });
});

describe('a part noted without connection', () => {
  const view = () => meetingWithUnsent(copyOf(open), [], []).open;
  const now = new Date('2026-12-20T15:00:00Z');

  it('is refused for the reasons the server would give', () => {
    expect(planMeetingPart(copyOf(open), view(), { part: 'COUNTED_CASH', amount: '' }, now)).toEqual({ ok: false, errors: ['Escriba el total de billetes.'] });
    expect(planMeetingPart(copyOf(open), view(), { part: 'TITLE', title: 'x'.repeat(81) }, now)).toEqual({
      ok: false,
      errors: ['El título debe tener como máximo 80 caracteres.'],
    });
    expect(planMeetingPart(copyOf(open), view(), { part: 'REAL_MONEY', accountId: 'a-xx', amount: '1.000', note: '' }, now)).toEqual({
      ok: false,
      errors: ['La cuenta no existe.'],
    });
    expect(planMeetingPart(copyOf(open), view(), { part: 'ATTENDEES', attendeeIds: ['u-xx'] }, now)).toEqual({
      ok: false,
      errors: ['Uno de los presentes no es de la iglesia.'],
    });
    expect(planMeetingPart(copyOf(open), view(), { part: 'OPEN', title: '' }, now)).toEqual({
      ok: false,
      errors: ['Ya hay una conciliación abierta: hay que cerrarla antes de abrir otra.'],
    });
    expect(planMeetingPart(copyOf(null), null, { part: 'COUNTED_CASH', amount: '1.000' }, now)).toEqual({ ok: false, errors: ['No hay una conciliación abierta.'] });
  });

  it('is taken when the server would take it', () => {
    expect(planMeetingPart(copyOf(open), view(), { part: 'COUNTED_CASH', amount: '2.158.000' }, now)).toEqual({ ok: true });
    expect(planMeetingPart(copyOf(open), view(), { part: 'ATTENDEES', attendeeIds: [] }, now)).toEqual({ ok: true });
    expect(planMeetingPart(copyOf(null), null, { part: 'OPEN', title: 'Reunión' }, now)).toEqual({ ok: true });
  });

  it('replaces the earlier unsent change of the same part, and only that one', () => {
    const first = unsentPart({ part: 'COUNTED_CASH', amount: '1.000' });
    const cash = unsentPart({ part: 'REAL_MONEY', accountId: 'a-ef', amount: '1.000', note: '' });
    const nequi = unsentPart({ part: 'REAL_MONEY', accountId: 'a-ne', amount: '1.000', note: '' });
    const again = unsentPart({ part: 'COUNTED_CASH', amount: '2.000' });
    const tithe = income('00000000-0000-4000-8000-000000000009', { amount: '1.000' });

    expect(keepLastPart<Unsent | UnsentMeeting>([first, tithe, cash, nequi], again)).toEqual([tithe, cash, nequi, again]);
    expect(partKey(cash.input)).not.toBe(partKey(nequi.input));
    expect(partKey(first.input)).toBe(partKey(again.input));
    expect(partKey(first.input)).not.toBe(partKey({ ...first.input, reconciliationId: 'otra' }));
  });
});

describe('closing', () => {
  it('needs connection and nothing unsent on this device, and says why', () => {
    expect(closeBlock({ online: false, sending: false, waiting: 0, rejected: 0 })).toBe('OFFLINE');
    expect(closeBlock({ online: true, sending: true, waiting: 2, rejected: 0 })).toBe('SENDING');
    expect(closeBlock({ online: true, sending: false, waiting: 0, rejected: 1 })).toBe('REJECTED');
    expect(closeBlock({ online: true, sending: false, waiting: 1, rejected: 0 })).toBe('WAITING');
    expect(closeBlock({ online: true, sending: false, waiting: 0, rejected: 0 })).toBeNull();
  });
});

describe('a part that stepped on a change from another device', () => {
  it('says which part, when the other change was made and both values', () => {
    expect(
      overwrittenText({ part: 'COUNTED_CASH', changedAt: new Date('2026-12-20T15:05:00Z'), before: '$2.150.000', after: '$2.158.000' }),
    ).toBe('El efectivo contado que envió pisó un cambio hecho desde otro dispositivo a las 10:05 a. m. Quedó el suyo, $2.158.000; el anterior, $2.150.000, está en la Bitácora.');
    expect(
      overwrittenText({ part: 'REAL_MONEY', account: 'Nequi del tesorero', changedAt: new Date('2026-12-20T15:05:00Z'), before: '$1.000', after: '$2.000' }),
    ).toBe('La plata real de Nequi del tesorero que envió pisó un cambio hecho desde otro dispositivo a las 10:05 a. m. Quedó la suya, $2.000; la anterior, $1.000, está en la Bitácora.');
    expect(
      overwrittenText({ part: 'ATTENDEES', changedAt: new Date('2026-12-20T15:05:00Z'), before: 'Pastor Inventado', after: 'Tesorera Inventada' }),
    ).toBe('Los presentes que envió pisaron un cambio hecho desde otro dispositivo a las 10:05 a. m. Quedaron los suyos, Tesorera Inventada; los anteriores, Pastor Inventado, están en la Bitácora.');
  });
});
