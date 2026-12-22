import type { MoneyAccount } from './accounts';
import { countedCashCheck, planCountedCash, type CountedCash } from './count';
import { fortnightSummary, type FortnightSummary } from './fortnight-summary';
import type { Fund, Rejection } from './funds';
import { bookAmount, generalFund, type Entry } from './ledger';
import { ledgerSummary, type LedgerSummary } from './ledger-summary';
import type { Cents } from './money';
import type { Member } from './members';
import {
  comparedBalances,
  comparedFund,
  differencesFrom,
  openRejection,
  pendingEntries,
  planOpen,
  planRealMoney,
  planTitleChange,
  type AccountDifference,
  type ChurchPerson,
  type NotedMoney,
  type Reconciliation,
} from './reconciliation';
import { clockLabel } from './time';
import type { TitheTotals } from './tithe-of-tithes';

export type MeetingPart =
  | { part: 'OPEN'; title: string }
  | { part: 'TITLE'; title: string }
  | { part: 'ATTENDEES'; attendeeIds: string[] }
  | { part: 'COUNTED_CASH'; amount: string }
  | { part: 'REAL_MONEY'; accountId: string; amount: string; note: string };

export type MeetingPartInput = MeetingPart & { reconciliationId: string; copyAt: Date };

export type UnsentMeeting = { kind: 'MEETING'; submissionId: string; deviceAt: Date; appVersion: string; input: MeetingPartInput };

export type OpenCopy = Reconciliation & { attendeeIds: string[]; counted: Cents | null; noted: NotedMoney };

export type MeetingCopy = {
  open: OpenCopy | null;
  pending: Entry[];
  balances: Record<string, Cents>;
  comparedFundId: string | null;
  previous: FortnightSummary['previous'];
  funds: Fund[];
  accounts: MoneyAccount[];
  members: Member[];
  people: ChurchPerson[];
};

export type OpenMeeting = Reconciliation & {
  attendeeIds: string[];
  pending: Entry[];
  ledgerSummary: LedgerSummary;
  countedCash: CountedCash;
  summary: FortnightSummary;
  differences: AccountDifference[];
};

export type MeetingMarks = { opened: boolean; title: boolean; attendees: boolean; countedCash: boolean; realMoney: string[]; income: Cents; expense: Cents };

export type MeetingView = { open: OpenMeeting | null; marks: MeetingMarks };

export type CloseBlock = 'OFFLINE' | 'SENDING' | 'REJECTED' | 'WAITING' | null;

export type OverwrittenPart = MeetingPart['part'] | 'DISTRIBUTION';

export type Overwritten = { part: OverwrittenPart; changedAt: Date; before: string; after: string; account?: string };

export function meetingCopy(input: {
  entries: readonly Entry[];
  funds: readonly Fund[];
  accounts: readonly MoneyAccount[];
  members: readonly Member[];
  people: readonly ChurchPerson[];
  open: OpenCopy | null;
  lastClosed: TitheTotals['previous']['closed'];
}): MeetingCopy {
  const { entries, funds, accounts, members, people, open, lastClosed } = input;
  const compared = open ? comparedFund(open, funds) : generalFund(funds)?.id;
  return {
    open,
    pending: pendingEntries(entries),
    balances: Object.fromEntries(comparedBalances(entries, compared)),
    comparedFundId: compared ?? null,
    previous: fortnightSummary(funds, entries, lastClosed).previous,
    funds: [...funds],
    accounts: [...accounts],
    members: [...members],
    people: [...people],
  };
}

const sum = (amounts: readonly Cents[]): Cents => amounts.reduce((total, amount) => total + amount, 0n);

function openedOnDevice(item: UnsentMeeting & { input: { part: 'OPEN' } }): OpenCopy | null {
  const planned = planOpen([], item.deviceAt, item.input.title);
  if (!planned.ok) return null;
  const { title, fortnight, meetingDate } = planned.reconciliation;
  return {
    id: item.input.reconciliationId,
    status: 'OPEN',
    title,
    fortnight,
    meetingDate,
    openedAt: item.deviceAt,
    closedAt: null,
    opening: false,
    generalFundOnly: true,
    attendeeIds: [],
    counted: null,
    noted: {},
  };
}

const isOpening = (item: UnsentMeeting): item is UnsentMeeting & { input: { part: 'OPEN' } } => item.input.part === 'OPEN';

const allActive = (accounts: readonly MoneyAccount[]) => accounts.map((account) => ({ ...account, active: true }));

function withPart(open: OpenCopy, input: MeetingPart, accounts: readonly MoneyAccount[]): OpenCopy {
  switch (input.part) {
    case 'TITLE': {
      const planned = planTitleChange(open, input.title);
      return planned.ok ? { ...open, title: planned.title } : open;
    }
    case 'ATTENDEES':
      return { ...open, attendeeIds: [...input.attendeeIds] };
    case 'COUNTED_CASH': {
      const planned = planCountedCash(open, input.amount);
      return planned.ok ? { ...open, counted: planned.amount } : open;
    }
    case 'REAL_MONEY': {
      const planned = planRealMoney(open, input, allActive(accounts), []);
      return planned.ok ? { ...open, noted: { ...open.noted, [planned.accountId]: planned.realMoney } } : open;
    }
    default:
      return open;
  }
}

const NO_MARKS = { opened: false, title: false, attendees: false, countedCash: false, realMoney: [] as string[] };

export function meetingWithUnsent(copy: MeetingCopy, entries: readonly Entry[], parts: readonly UnsentMeeting[]): MeetingView {
  const amounts = entries.map(bookAmount);
  const moved = { income: sum(amounts.filter((amount) => amount > 0n)), expense: -sum(amounts.filter((amount) => amount < 0n)) };
  const opening = copy.open ? undefined : parts.find(isOpening);
  const base = copy.open ?? (opening ? openedOnDevice(opening) : null);
  if (!base) return { open: null, marks: { ...NO_MARKS, ...moved } };

  const ids = new Set([base.id, ...parts.filter(isOpening).map((item) => item.input.reconciliationId)]);
  const mine = parts.filter((item) => ids.has(item.input.reconciliationId) && !isOpening(item));
  const current = mine.reduce((open, item) => withPart(open, item.input, copy.accounts), base);
  const { attendeeIds, counted, noted, ...reconciliation } = current;

  const all = [...copy.pending, ...entries];
  const pending = pendingEntries(all);
  const fresh = fortnightSummary(copy.funds, all, null);
  const book = new Map(Object.entries(copy.balances));
  for (const [accountId, amount] of comparedBalances(entries, copy.comparedFundId ?? undefined)) book.set(accountId, (book.get(accountId) ?? 0n) + amount);

  const touched = (part: MeetingPart['part']) => mine.some((item) => item.input.part === part);
  return {
    open: {
      ...reconciliation,
      attendeeIds,
      pending,
      ledgerSummary: ledgerSummary(copy.funds, copy.members, all, copy.accounts),
      countedCash: countedCashCheck(copy.funds, pending, counted, copy.accounts),
      summary: { ...fresh, previous: copy.previous, total: fresh.fortnight + copy.previous.balance },
      differences: differencesFrom(book, copy.accounts, noted),
    },
    marks: {
      opened: Boolean(opening),
      title: touched('TITLE'),
      attendees: touched('ATTENDEES'),
      countedCash: touched('COUNTED_CASH'),
      realMoney: [...new Set(mine.flatMap((item) => (item.input.part === 'REAL_MONEY' ? [item.input.accountId] : [])))],
      ...moved,
    },
  };
}

const NOT_OURS = 'Uno de los presentes no es de la iglesia.';

export function planMeetingPart(copy: MeetingCopy, open: OpenMeeting | null, part: MeetingPart, now: Date): { ok: true } | Rejection {
  const taken = (planned: { ok: true } | Rejection): { ok: true } | Rejection => (planned.ok ? { ok: true } : planned);
  switch (part.part) {
    case 'OPEN':
      return taken(planOpen(open ? [open] : [], now, part.title));
    case 'TITLE':
      return taken(planTitleChange(open, part.title));
    case 'COUNTED_CASH':
      return taken(planCountedCash(open, part.amount));
    case 'REAL_MONEY': {
      const listed = new Set(open?.differences.map((line) => line.accountId));
      const accounts = copy.accounts.map((account) => (listed.has(account.id) ? { ...account, active: true } : account));
      return taken(planRealMoney(open, part, accounts, []));
    }
    case 'ATTENDEES': {
      const rejection = openRejection(open);
      if (rejection) return rejection;
      const people = new Set(copy.people.map((person) => person.userId));
      return part.attendeeIds.every((id) => people.has(id)) ? { ok: true } : { ok: false, errors: [NOT_OURS] };
    }
  }
}

export function partKey(input: MeetingPartInput): string {
  const key = `${input.reconciliationId}:${input.part}`;
  return input.part === 'REAL_MONEY' ? `${key}:${input.accountId}` : key;
}

export function keepLastPart<T extends { kind: string; input: unknown }>(items: readonly T[], item: T): T[] {
  const keyOf = (one: T) => (one.kind === 'MEETING' ? partKey(one.input as MeetingPartInput) : null);
  const key = keyOf(item);
  return [...items.filter((one) => key === null || keyOf(one) !== key), item];
}

export function closeBlock({ online, sending, waiting, rejected }: { online: boolean; sending: boolean; waiting: number; rejected: number }): CloseBlock {
  if (!online) return 'OFFLINE';
  if (sending) return 'SENDING';
  if (rejected > 0) return 'REJECTED';
  if (waiting > 0) return 'WAITING';
  return null;
}

type Gender = 'masculine' | 'feminine' | 'plural';

const PART_NAMES: Record<OverwrittenPart, (account?: string) => [string, Gender]> = {
  OPEN: () => ['La conciliación', 'feminine'],
  TITLE: () => ['El título', 'masculine'],
  ATTENDEES: () => ['Los presentes', 'plural'],
  COUNTED_CASH: () => ['El efectivo contado', 'masculine'],
  REAL_MONEY: (account) => [`La plata real de ${account ?? 'la cuenta'}`, 'feminine'],
  DISTRIBUTION: () => ['El reparto', 'masculine'],
};

const ENDINGS: Record<Gender, { stepped: string; kept: string; earlier: string; is: string }> = {
  masculine: { stepped: 'pisó', kept: 'Quedó el suyo', earlier: 'el anterior', is: 'está' },
  feminine: { stepped: 'pisó', kept: 'Quedó la suya', earlier: 'la anterior', is: 'está' },
  plural: { stepped: 'pisaron', kept: 'Quedaron los suyos', earlier: 'los anteriores', is: 'están' },
};

export function overwrittenText({ part, account, changedAt, before, after }: Overwritten): string {
  const [name, gender] = PART_NAMES[part](account);
  const { stepped, kept, earlier, is } = ENDINGS[gender];
  const clock = clockLabel(changedAt);
  return `${name} que envió ${stepped} un cambio hecho desde otro dispositivo a las ${clock}${clock.endsWith('.') ? '' : '.'} ${kept}, ${after}; ${earlier}, ${before}, ${is} en la Bitácora.`;
}
