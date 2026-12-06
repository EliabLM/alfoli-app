import { randomUUID } from 'node:crypto';
import type { Prisma } from '@/generated/prisma/client';
import type { Tx } from './tenancy';

export type AuditEntry = {
  churchId: string;
  userId: string;
  /** `<entity>.<verb>`: church.created, fund.renamed... */
  action: string;
  entity: string;
  entityId: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
};

/**
 * Appends one entry to the audit log (spec #1, stories 58 and 59). Call it in
 * the same transaction as the change, so a failed change leaves no entry.
 */
export async function writeAuditLog(tx: Tx, entry: AuditEntry): Promise<void> {
  await tx.auditLog.create({ data: { id: randomUUID(), ...entry } });
}
