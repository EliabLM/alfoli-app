import type { Unsent } from '@/domain/unsent';

const text = (value: unknown) => (typeof value === 'string' ? value : '');

const flag = (value: unknown) => value === true;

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

export function unsentFromBrowser(item: Unsent): Unsent {
  const kind = text(item?.kind);
  return {
    kind,
    submissionId: text(item?.submissionId),
    deviceAt: new Date(item?.deviceAt instanceof Date ? item.deviceAt : text(item?.deviceAt)),
    appVersion: text(item?.appVersion),
    input: inputFromBrowser(kind, (item?.input ?? {}) as Record<string, unknown>),
  } as Unsent;
}

export type UnsentBody = { item: Unsent; owner: string };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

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
