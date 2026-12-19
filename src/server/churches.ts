import { randomUUID } from 'node:crypto';
import { Prisma } from '@/generated/prisma/client';
import { hashPassword } from 'better-auth/crypto';
import type { ChurchStatus } from '@/domain/church-details';
import { planNewChurch, type NewChurchInput } from '@/domain/church';
import type { LegalTextType } from '@/domain/legal-texts';
import { writeAuditLog } from './audit';
import type { Db } from './db';
import { flags } from './flags';
import { recordLegalAcceptance } from './legal-texts';
import { enterChurch } from './tenancy';
import { inChurchOf, NotAllowedError } from './treasury';

export class NewChurchError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join(' '));
    this.name = 'NewChurchError';
  }
}

export class EmailTakenError extends NewChurchError {
  constructor(readonly email: string) {
    super([`Ya existe un usuario con el correo ${email}.`]);
    this.name = 'EmailTakenError';
  }
}

export type SignupAcceptance = { types: LegalTextType[]; representsChurch: boolean };

export async function createChurch(
  db: Db,
  input: NewChurchInput,
  options: { signup?: SignupAcceptance } = {},
): Promise<{ churchId: string; userId: string }> {
  const result = planNewChurch(input);
  if (!result.ok) throw new NewChurchError(result.errors);
  const { plan } = result;
  const { signup } = options;

  const churchId = randomUUID();
  const userId = randomUUID();
  const passwordHash = await hashPassword(plan.treasurer.password);

  await db.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({ where: { email: plan.treasurer.email }, select: { id: true } });
    if (existing) throw new EmailTakenError(plan.treasurer.email);

    try {
      await tx.user.create({
        data: {
          id: userId,
          name: plan.treasurer.name,
          email: plan.treasurer.email,
          accounts: { create: { id: randomUUID(), accountId: userId, providerId: 'credential', password: passwordHash } },
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new EmailTakenError(plan.treasurer.email);
      throw error;
    }

    await enterChurch(tx, churchId);
    await tx.church.create({
      data: {
        id: churchId,
        name: plan.churchName,
        status: signup ? 'PENDING' : 'ACTIVE',
        activatedAt: signup ? null : new Date(),
        ...plan.details,
      },
    });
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
        ...(plan.details && { details: plan.details }),
        treasurerId: userId,
        funds: plan.funds.map((fund) => fund.name),
        ministries: plan.ministries.map((ministry) => ministry.name),
        accounts: plan.accounts.map((account) => account.name),
        lineItems: plan.lineItems.map((lineItem) => lineItem.name),
        ...(signup && { status: 'PENDING' }),
      },
    });
    if (signup) {
      await flags.require(tx, churchId, 'legal-texts');
      await recordLegalAcceptance(tx, { churchId, userId, types: signup.types, representsChurch: signup.representsChurch });
    }
  });

  return { churchId, userId };
}

export type ChurchOfUser = { id: string; name: string; role: 'TREASURER' | 'PASTOR'; status: ChurchStatus; createdAt: Date; withdrawnAt: Date | null };

export async function findChurchOfUser(db: Db, userId: string): Promise<ChurchOfUser | null> {
  try {
    return await inChurchOf(db, userId, async ({ tx, churchId, role }) => {
      const church = await tx.church.findUniqueOrThrow({ where: { id: churchId }, select: { id: true, name: true, status: true, createdAt: true, withdrawnAt: true } });
      return { ...church, role };
    });
  } catch (error) {
    if (error instanceof NotAllowedError) return null;
    throw error;
  }
}
