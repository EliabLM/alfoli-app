import type { Rejection } from '@/domain/funds';
import { Prisma, type MembershipRole } from '@/generated/prisma/client';
import { writeAuditLog, type AuditEntry } from '../audit';
import type { Db } from '../db';
import { enterChurch, type Tx } from '../tenancy';

/**
 * Treasury service: the only layer the server actions call (spec #1). Each
 * operation resolves the church from the user's membership (never from the
 * client), checks the role, loads the state, asks the domain and saves the
 * result together with its audit entry, all in one transaction.
 */

/** The domain or the service rejected the operation; `errors` are for the user. */
export class TreasuryError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join(' '));
    this.name = 'TreasuryError';
  }
}

/** The user may not do this in any church. */
export class NotAllowedError extends TreasuryError {
  constructor(message: string) {
    super([message]);
    this.name = 'NotAllowedError';
  }
}

export type Context = { tx: Tx; churchId: string; userId: string; role: MembershipRole };

/** Opens a transaction inside the user's church. v1 has one church per user. */
export function inChurchOf<T>(db: Db, userId: string, fn: (context: Context) => Promise<T>): Promise<T> {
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
  });
}

export type WriteContext = {
  tx: Tx;
  churchId: string;
  /** Appends to the audit log in this same transaction. */
  log: (entry: Omit<AuditEntry, 'churchId' | 'userId'>) => Promise<void>;
};

/**
 * Runs a write as the treasurer of the user's church. Pastors only read
 * (story 5). If fn throws, its changes and its audit entries are rolled back.
 */
export function asTreasurer<T>(db: Db, userId: string, fn: (context: WriteContext) => Promise<T>): Promise<T> {
  return inChurchOf(db, userId, ({ tx, churchId, role }) => {
    if (role !== 'TREASURER') throw new NotAllowedError('Solo el tesorero puede hacer cambios.');
    const log: WriteContext['log'] = (entry) => writeAuditLog(tx, { churchId, userId, ...entry });
    return fn({ tx, churchId, log });
  });
}

export function orThrow<T extends { ok: true }>(result: T | Rejection): T {
  if (!result.ok) throw new TreasuryError(result.errors);
  return result;
}

/**
 * Runs a write that sets a name. If another transaction took the same name a
 * moment before (the unique index of the church ignores capitals), the user
 * gets the domain's message instead of a crash. `noun` is the word the
 * domain uses for the catalog ('fondo', 'ministerio', 'rubro').
 */
export function orNameTaken<T>(noun: string, name: string, write: () => Promise<T>): Promise<T> {
  return orTaken(`Ya existe un ${noun} con el nombre «${name}».`, write);
}

/** Runs a write; if a unique index refuses it, the user gets `message` instead of a crash. */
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
