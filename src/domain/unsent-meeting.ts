import type { MoneyAccount } from './accounts';
import type { CountedCash } from './count';
import type { FortnightSummary } from './fortnight-summary';
import type { Fund, Rejection } from './funds';
import type { Entry } from './ledger';
import type { LedgerSummary } from './ledger-summary';
import type { Cents } from './money';
import type { Member } from './members';
import type { AccountDifference, ChurchPerson, NotedMoney, Reconciliation } from './reconciliation';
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
  void input;
  throw new Error('meetingCopy');
}

export function meetingWithUnsent(copy: MeetingCopy, entries: readonly Entry[], parts: readonly UnsentMeeting[]): MeetingView {
  void copy;
  void entries;
  void parts;
  throw new Error('meetingWithUnsent');
}

export function planMeetingPart(copy: MeetingCopy, open: OpenMeeting | null, part: MeetingPart, now: Date): { ok: true } | Rejection {
  void copy;
  void open;
  void part;
  void now;
  throw new Error('planMeetingPart');
}

export function partKey(input: MeetingPartInput): string {
  void input;
  throw new Error('partKey');
}

export function keepLastPart<T extends { kind: string; input: unknown }>(items: readonly T[], item: T): T[] {
  void items;
  void item;
  throw new Error('keepLastPart');
}

export function closeBlock(state: { online: boolean; sending: boolean; waiting: number; rejected: number }): CloseBlock {
  void state;
  throw new Error('closeBlock');
}

export function overwrittenText(overwritten: Overwritten): string {
  void overwritten;
  throw new Error('overwrittenText');
}
