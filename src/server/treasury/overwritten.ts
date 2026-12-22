import type { Overwritten, OverwrittenPart } from '@/domain/unsent-meeting';
import type { Tx } from '../tenancy';
import type { WriteContext } from './context';

export type Watched = {
  reconciliationId: string;
  part: OverwrittenPart;
  actions: readonly string[];
  copyAt: Date;
  before: string;
  after: string;
  accountId?: string;
  account?: string;
};

export async function findOverwritten(tx: Tx, watched: Watched): Promise<Overwritten | null> {
  const { reconciliationId, part, actions, copyAt, before, after, accountId, account } = watched;
  const last = await tx.auditLog.findFirst({
    where: {
      entityId: reconciliationId,
      action: { in: [...actions] },
      createdAt: { gt: copyAt },
      ...(accountId && { after: { path: ['accountId'], equals: accountId } }),
    },
    orderBy: { seq: 'desc' },
    select: { createdAt: true },
  });
  if (!last) return null;
  return { part, changedAt: last.createdAt, before, after, ...(account && { account }) };
}

export async function logOverwritten(log: WriteContext['log'], reconciliationId: string, overwritten: Overwritten | null, accountId?: string): Promise<void> {
  if (!overwritten) return;
  const { part, changedAt, before, after } = overwritten;
  const account = accountId ? { accountId } : {};
  await log({
    action: 'reconciliation.changeOverwritten',
    entity: 'Reconciliation',
    entityId: reconciliationId,
    before: { part, value: before, changedAt: changedAt.toISOString(), ...account },
    after: { part, value: after, ...account },
  });
}

export async function watching(
  tx: Tx,
  copyAt: Date | undefined,
  watched: Omit<Watched, 'copyAt'>,
): Promise<Overwritten | null> {
  return copyAt ? findOverwritten(tx, { ...watched, copyAt }) : null;
}
