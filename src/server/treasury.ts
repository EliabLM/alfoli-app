import { randomUUID } from 'node:crypto';
import { planNewFund, type Fund, type Rejection } from '@/domain/funds';
import type { MembershipRole } from '@/generated/prisma/client';
import { writeAuditLog, type AuditEntry } from './audit';
import type { Db } from './db';
import { enterChurch, type Tx } from './tenancy';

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

type Context = { tx: Tx; churchId: string; userId: string; role: MembershipRole };

/** Opens a transaction inside the user's church. v1 has one church per user. */
function inChurchOf<T>(db: Db, userId: string, fn: (context: Context) => Promise<T>): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.user_id', ${userId}, true)`;
    const membership = await tx.membership.findFirst({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      select: { churchId: true, role: true },
    });
    if (!membership) throw new NotAllowedError('Tu usuario no pertenece a ninguna iglesia.');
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

function orThrow<T extends { ok: true }>(result: T | Rejection): T {
  if (!result.ok) throw new TreasuryError(result.errors);
  return result;
}

// ---------------------------------------------------------------------------
// Funds
// ---------------------------------------------------------------------------

const FUND_FIELDS = { id: true, name: true, kind: true, active: true, restricted: true } as const;

/** Snapshot of a fund for the audit log. */
function fundSnapshot({ name, kind, active, restricted }: Fund) {
  return { name, kind, active, restricted };
}

async function loadFunds(tx: Tx): Promise<Fund[]> {
  const funds = await tx.fund.findMany({ select: FUND_FIELDS });
  return funds.sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

/** The funds of the user's church, by name. Treasurer and pastors read them. */
export function listFunds(db: Db, userId: string): Promise<Fund[]> {
  return inChurchOf(db, userId, ({ tx }) => loadFunds(tx));
}

export function createFund(db: Db, userId: string, input: { name: string; restricted?: boolean }): Promise<Fund> {
  return asTreasurer(db, userId, async ({ tx, churchId, log }) => {
    const { fund: planned } = orThrow(planNewFund(await loadFunds(tx), input));
    const fund = await tx.fund.create({ data: { id: randomUUID(), churchId, ...planned }, select: FUND_FIELDS });
    await log({ action: 'fund.created', entity: 'Fund', entityId: fund.id, after: fundSnapshot(fund) });
    return fund;
  });
}
