import { randomUUID } from 'node:crypto';
import type { Prisma } from '@/generated/prisma/client';
import type { Tx } from './tenancy';

export type AuditEntry = {
  churchId: string;
  userId: string;
  action: string;
  entity: string;
  entityId: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
  deviceAt?: Date;
};

export async function writeAuditLog(tx: Tx, entry: AuditEntry): Promise<void> {
  await tx.auditLog.create({ data: { id: randomUUID(), ...entry } });
}

export type SystemAuditEntry = {
  operator: string;
  action: string;
  entity: string;
  entityId: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
};

export async function writeSystemAuditLog(tx: Tx, entry: SystemAuditEntry): Promise<void> {
  await tx.systemAuditLog.create({ data: { id: randomUUID(), ...entry } });
}
