import { randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import { planNewChurch, type NewChurchInput } from '@/domain/church';
import { writeAuditLog } from './audit';
import type { Db } from './db';
import { enterChurch } from './tenancy';
import { inChurchOf, NotAllowedError } from './treasury';

export class NewChurchError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join(' '));
    this.name = 'NewChurchError';
  }
}

/**
 * Registers a church with its treasurer and initial catalogs, all in one
 * transaction (spec #1, story 1). The treasurer signs in with Better Auth's
 * email and password, so the account is stored the way Better Auth reads it.
 */
export async function createChurch(db: Db, input: NewChurchInput): Promise<{ churchId: string; userId: string }> {
  const result = planNewChurch(input);
  if (!result.ok) throw new NewChurchError(result.errors);
  const { plan } = result;

  const churchId = randomUUID();
  const userId = randomUUID();
  const passwordHash = await hashPassword(plan.treasurer.password);

  await db.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({ where: { email: plan.treasurer.email }, select: { id: true } });
    if (existing) throw new NewChurchError([`Ya existe un usuario con el correo ${plan.treasurer.email}.`]);

    await tx.user.create({
      data: {
        id: userId,
        name: plan.treasurer.name,
        email: plan.treasurer.email,
        accounts: { create: { id: randomUUID(), accountId: userId, providerId: 'credential', password: passwordHash } },
      },
    });

    await enterChurch(tx, churchId);
    await tx.church.create({ data: { id: churchId, name: plan.churchName } });
    await tx.membership.create({ data: { id: randomUUID(), churchId, userId, role: 'TREASURER' } });
    const funds = plan.funds.map((fund) => ({ id: randomUUID(), churchId, ...fund }));
    await tx.fund.createMany({ data: funds });
    const ministries = plan.ministries.map((ministry) => ({ id: randomUUID(), churchId, ...ministry }));
    await tx.ministry.createMany({ data: ministries });
    const titheOfTithesId = funds.find((fund) => fund.kind === 'TITHE_OF_TITHES')!.id;
    const administrationId = ministries.find((ministry) => ministry.kind === 'ADMINISTRATION')!.id;
    await tx.lineItem.createMany({
      data: plan.lineItems.map((lineItem) => ({
        id: randomUUID(),
        churchId,
        ...lineItem,
        ...(lineItem.type === 'TRANSFER' ? { toFundId: titheOfTithesId } : { ministryId: administrationId }),
      })),
    });
    await tx.moneyAccount.createMany({
      data: plan.accounts.map((account) => ({ id: randomUUID(), churchId, ...account })),
    });
    await writeAuditLog(tx, {
      churchId,
      userId,
      action: 'church.created',
      entity: 'Church',
      entityId: churchId,
      after: {
        name: plan.churchName,
        treasurer: plan.treasurer.email,
        funds: plan.funds.map((fund) => fund.name),
        ministries: plan.ministries.map((ministry) => ministry.name),
        accounts: plan.accounts.map((account) => account.name),
        lineItems: plan.lineItems.map((lineItem) => lineItem.name),
      },
    });
  });

  return { churchId, userId };
}

export type ChurchOfUser = { id: string; name: string; role: 'TREASURER' | 'PASTOR' };

/** The church a signed-in user works in, or null if they have none. v1 has one church per user. */
export async function findChurchOfUser(db: Db, userId: string): Promise<ChurchOfUser | null> {
  try {
    return await inChurchOf(db, userId, async ({ tx, churchId, role }) => {
      const church = await tx.church.findUniqueOrThrow({ where: { id: churchId }, select: { id: true, name: true } });
      return { ...church, role };
    });
  } catch (error) {
    if (error instanceof NotAllowedError) return null;
    throw error;
  }
}
