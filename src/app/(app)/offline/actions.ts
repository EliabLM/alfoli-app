'use server';

import type { Unsent } from '@/domain/unsent';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { receiveUnsent, type UnsentAnswer } from '@/server/treasury';

const text = (value: unknown) => (typeof value === 'string' ? value : '');

function fromBrowser(item: Unsent): Unsent {
  const input = (item?.input ?? {}) as Record<string, unknown>;
  return {
    kind: text(item?.kind) as Unsent['kind'],
    submissionId: text(item?.submissionId),
    deviceAt: new Date(item?.deviceAt instanceof Date ? item.deviceAt : text(item?.deviceAt)),
    appVersion: text(item?.appVersion),
    input: {
      date: text(input.date),
      concept: text(input.concept),
      amount: text(input.amount),
      fundId: text(input.fundId),
      incomeClass: text(input.incomeClass),
      accountId: text(input.accountId),
      memberId: text(input.memberId),
      anonymous: input.anonymous === true,
    },
  };
}

export async function sendUnsentAction(item: Unsent, owner: string): Promise<UnsentAnswer> {
  const { user } = await requireAppAccess();
  return receiveUnsent(getDb(), user.id, fromBrowser(item), text(owner));
}
