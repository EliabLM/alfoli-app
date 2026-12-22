import type { DistributionLineInput } from '@/domain/distribution';
import type { Unsent } from '@/domain/unsent';
import type { MeetingPart } from '@/domain/unsent-meeting';

const text = (value: unknown) => (typeof value === 'string' ? value : '');

const flag = (value: unknown) => value === true;

const time = (value: unknown) => new Date(value instanceof Date ? value : text(value));

const UNREADABLE = { part: 'UNREADABLE' as 'OPEN', title: '' };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function lineFromBrowser(raw: unknown): DistributionLineInput {
  const line = isObject(raw) ? raw : {};
  return {
    id: text(line.id),
    lineItemId: text(line.lineItemId),
    concept: text(line.concept),
    ministryId: text(line.ministryId) || null,
    parts: (Array.isArray(line.parts) ? line.parts : []).map((part) => {
      const one = isObject(part) ? part : {};
      return { accountId: text(one.accountId), amount: text(one.amount) };
    }),
  };
}

function partFromBrowser(input: Record<string, unknown>): MeetingPart {
  const part = text(input.part);
  switch (part) {
    case 'ATTENDEES':
      return { part, attendeeIds: (Array.isArray(input.attendeeIds) ? input.attendeeIds : []).map(text) };
    case 'COUNTED_CASH':
      return { part, amount: text(input.amount) };
    case 'REAL_MONEY':
      return { part, accountId: text(input.accountId), amount: text(input.amount), note: text(input.note) };
    case 'DISTRIBUTION':
      return Array.isArray(input.lines) ? { part, lines: input.lines.map(lineFromBrowser) } : UNREADABLE;
    default:
      return { part: part as 'OPEN' | 'TITLE', title: text(input.title) };
  }
}

function inputFromBrowser(kind: string, input: Record<string, unknown>) {
  const common = { date: text(input.date), concept: text(input.concept), amount: text(input.amount), fundId: text(input.fundId) };
  switch (kind) {
    case 'EXPENSE':
      return {
        ...common,
        accountId: text(input.accountId),
        memberId: text(input.memberId),
        incomeClass: text(input.incomeClass),
        ministryId: text(input.ministryId),
        lineItemId: text(input.lineItemId),
        relatedParty: flag(input.relatedParty),
      };
    case 'ACCOUNT_TRANSFER':
      return { ...common, fromAccountId: text(input.fromAccountId), toAccountId: text(input.toAccountId) };
    case 'OUTFLOW':
      return common;
    case 'MEMBER':
      return { name: text(input.name), type: text(input.type) };
    default:
      return {
        ...common,
        incomeClass: text(input.incomeClass),
        accountId: text(input.accountId),
        memberId: text(input.memberId),
        anonymous: flag(input.anonymous),
      };
  }
}

function unsentFromBrowser(item: Unsent): Unsent {
  const kind = text(item?.kind);
  const input = (item?.input ?? {}) as Record<string, unknown>;
  if (kind === 'MEETING') {
    return {
      kind: 'MEETING',
      submissionId: text(item?.submissionId),
      deviceAt: time(item?.deviceAt),
      appVersion: text(item?.appVersion),
      input: { ...partFromBrowser(input), reconciliationId: text(input.reconciliationId), copyAt: time(input.copyAt) },
    };
  }
  return {
    kind,
    submissionId: text(item?.submissionId),
    deviceAt: new Date(item?.deviceAt instanceof Date ? item.deviceAt : text(item?.deviceAt)),
    appVersion: text(item?.appVersion),
    input: inputFromBrowser(kind, input),
  } as Unsent;
}

export type UnsentBody = { item: Unsent; owner: string };

export function parseUnsentBody(raw: string): UnsentBody | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(parsed) || !isObject(parsed.item)) return null;
  return { item: unsentFromBrowser(parsed.item as unknown as Unsent), owner: text(parsed.owner) };
}
