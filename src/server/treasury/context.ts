import { writeRejection } from '@/domain/church-details';
import type { Rejection } from '@/domain/funds';
import { Prisma, type MembershipRole } from '@/generated/prisma/client';
import { writeAuditLog, type AuditEntry } from '../audit';
import type { Db } from '../db';
import { enterChurch, type Tx } from '../tenancy';

export class TreasuryError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join(' '));
    this.name = 'TreasuryError';
  }
}

export class NotAllowedError extends TreasuryError {
  constructor(message: string) {
    super([message]);
    this.name = 'NotAllowedError';
  }
}

export class EarlierSubmissionError extends TreasuryError {
  constructor(
    message: string,
    readonly entryId: string,
  ) {
    super([message]);
    this.name = 'EarlierSubmissionError';
  }
}

export type Context = { tx: Tx; churchId: string; userId: string; role: MembershipRole };

export function inChurchOf<T>(db: Db, userId: string, fn: (context: Context) => Promise<T>, timeout?: number): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.user_id', ${userId}, true)`;
    const membership = await tx.membership.findFirst({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      select: { churchId: true, role: true },
    });
    if (!membership) throw new NotAllowedError('Su usuario no pertenece a ninguna iglesia.');
    await enterChurch(tx, membership.churchId);
    return fn({ tx, churchId: membership.churchId, userId, role: membership.role });
  }, timeout === undefined ? undefined : { timeout });
}

export async function requireActiveChurch(tx: Tx, churchId: string): Promise<void> {
  const { status } = await tx.church.findUniqueOrThrow({ where: { id: churchId }, select: { status: true } });
  const rejection = writeRejection(status);
  if (rejection) throw new NotAllowedError(rejection);
}

export function inActiveChurchOf<T>(db: Db, userId: string, fn: (context: Context) => Promise<T>, timeout?: number): Promise<T> {
  return inChurchOf(
    db,
    userId,
    async (context) => {
      await requireActiveChurch(context.tx, context.churchId);
      return fn(context);
    },
    timeout,
  );
}

export type WriteContext = {
  tx: Tx;
  churchId: string;
  log: (entry: Omit<AuditEntry, 'churchId' | 'userId'>) => Promise<void>;
};

export type Recorded = { deviceAt?: Date; copyAt?: Date };

export function asTreasurer<T>(db: Db, userId: string, fn: (context: WriteContext) => Promise<T>, { deviceAt }: Recorded = {}): Promise<T> {
  return inActiveChurchOf(db, userId, async ({ tx, churchId, role }) => {
    if (role !== 'TREASURER') throw new NotAllowedError('Solo el tesorero puede hacer cambios.');
    const log: WriteContext['log'] = (entry) => writeAuditLog(tx, { churchId, userId, ...entry, ...(deviceAt && { deviceAt }) });
    return fn({ tx, churchId, log });
  });
}

export function changedFields<T extends object>(before: T, after: T): { data: Partial<T>; previous: Partial<T> } {
  const keys = (Object.keys(after) as (keyof T)[]).filter((key) => before[key] !== after[key]);
  const pick = (item: T) => Object.fromEntries(keys.map((key) => [key, item[key]])) as Partial<T>;
  return { data: pick(after), previous: pick(before) };
}

export function orThrow<T extends { ok: true }>(result: T | Rejection): T {
  if (!result.ok) throw new TreasuryError(result.errors);
  return result;
}

export function orNameTaken<T>(noun: string, name: string, write: () => Promise<T>): Promise<T> {
  return orTaken(`Ya existe un ${noun} con el nombre «${name}».`, write);
}

export async function orTaken<T>(message: string, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new TreasuryError([message]);
    }
    throw error;
  }
}
