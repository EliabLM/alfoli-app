import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import {
  invitationExpiry,
  invitationStatus,
  normalizeEmail,
  planAcceptance,
  planInvitation,
  type InvitationStatus,
  type TeamPerson,
} from '@/domain/team';
import type { Db } from '../db';
import { enterChurch, type Tx } from '../tenancy';
import { asTreasurer, inChurchOf, orThrow, orTaken, requireActiveChurch, TreasuryError } from './context';

export type TeamMember = TeamPerson & { membershipId: string; userId: string; since: Date };
export type InvitationRow = {
  id: string;
  email: string;
  status: Exclude<InvitationStatus, 'accepted'>;
  createdAt: Date;
  expiresAt: Date;
};
export type Team = { people: TeamMember[]; invitations: InvitationRow[] };

export type IssuedInvitation = { id: string; token: string };

const UNUSABLE = 'Esta invitación ya no sirve: venció o ya se usó.';

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');

export function listTeam(db: Db, userId: string): Promise<Team> {
  return inChurchOf(db, userId, async ({ tx }) => {
    const [memberships, invitations] = await Promise.all([
      tx.membership.findMany({
        select: { id: true, userId: true, role: true, createdAt: true, user: { select: { name: true, email: true } } },
      }),
      tx.invitation.findMany({ where: { acceptedAt: null }, orderBy: { createdAt: 'asc' } }),
    ]);
    const now = new Date();
    return {
      people: memberships
        .map((m) => ({
          membershipId: m.id,
          userId: m.userId,
          name: m.user.name,
          email: m.user.email,
          role: m.role,
          since: m.createdAt,
        }))
        .sort((a, b) => (a.role === b.role ? a.since.getTime() - b.since.getTime() : a.role === 'TREASURER' ? -1 : 1)),
      invitations: invitations.map((invitation) => ({
        id: invitation.id,
        email: invitation.email,
        status: invitationStatus(invitation, now) === 'expired' ? ('expired' as const) : ('pending' as const),
        createdAt: invitation.createdAt,
        expiresAt: invitation.expiresAt,
      })),
    };
  });
}

export function invitePastor(db: Db, userId: string, input: { email: string }): Promise<IssuedInvitation> {
  return asTreasurer(db, userId, async ({ tx, churchId, log }) => {
    const [memberships, pending, account] = await Promise.all([
      tx.membership.findMany({ select: { role: true, user: { select: { name: true, email: true } } } }),
      tx.invitation.findMany({ where: { acceptedAt: null }, select: { email: true } }),
      tx.user.findUnique({ where: { email: normalizeEmail(input.email) }, select: { id: true } }),
    ]);
    const team = memberships.map(({ role, user }) => ({ role, name: user.name, email: user.email }));
    const { email } = orThrow(
      planInvitation(input.email, {
        team,
        pendingEmails: pending.map((row) => row.email),
        hasAccountElsewhere: account !== null && !team.some((person) => normalizeEmail(person.email) === normalizeEmail(input.email)),
      }),
    );
    const token = newToken();
    const invitation = await orTaken('Ese correo ya tiene una invitación pendiente. Use «Enviar otra vez».', () =>
      tx.invitation.create({
        data: {
          id: randomUUID(),
          churchId,
          email,
          role: 'PASTOR',
          tokenHash: hashToken(token),
          expiresAt: invitationExpiry(new Date()),
          createdBy: userId,
        },
        select: { id: true },
      }),
    );
    await log({ action: 'invitation.created', entity: 'Invitation', entityId: invitation.id, after: { role: 'PASTOR' } });
    return { id: invitation.id, token };
  });
}

export function resendInvitation(db: Db, userId: string, invitationId: string): Promise<IssuedInvitation> {
  return asTreasurer(db, userId, async ({ tx, log }) => {
    const token = newToken();
    const { count } = await tx.invitation.updateMany({
      where: { id: invitationId, acceptedAt: null },
      data: { tokenHash: hashToken(token), expiresAt: invitationExpiry(new Date()) },
    });
    if (count !== 1) throw new TreasuryError(['No encontramos esa invitación.']);
    await log({ action: 'invitation.resent', entity: 'Invitation', entityId: invitationId });
    return { id: invitationId, token };
  });
}

export type InvitationView = { status: InvitationStatus; email: string; churchName: string; invitedBy: string };

async function withInvitation<T>(
  db: Db,
  token: string,
  fn: (tx: Tx, invitation: { id: string; churchId: string; email: string; role: 'TREASURER' | 'PASTOR'; expiresAt: Date; acceptedAt: Date | null; createdBy: string }) => Promise<T>,
): Promise<T | null> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.invitation_token', ${hashToken(token)}, true)`;
    const invitation = await tx.invitation.findFirst({ where: { tokenHash: hashToken(token) } });
    if (!invitation) return null;
    await enterChurch(tx, invitation.churchId);
    return fn(tx, invitation);
  });
}

export function findInvitation(db: Db, token: string): Promise<InvitationView | null> {
  return withInvitation(db, token, async (tx, invitation) => {
    const [church, inviter] = await Promise.all([
      tx.church.findUniqueOrThrow({ where: { id: invitation.churchId }, select: { name: true } }),
      tx.user.findUniqueOrThrow({ where: { id: invitation.createdBy }, select: { name: true } }),
    ]);
    return {
      status: invitationStatus(invitation, new Date()),
      email: invitation.email,
      churchName: church.name,
      invitedBy: inviter.name,
    };
  });
}

export async function acceptInvitation(
  db: Db,
  token: string,
  input: { name: string; password: string },
): Promise<{ userId: string; email: string }> {
  const accepted = await withInvitation(db, token, async (tx, invitation) => {
    await requireActiveChurch(tx, invitation.churchId);
    if (invitationStatus(invitation, new Date()) !== 'pending') throw new TreasuryError([UNUSABLE]);
    const { name, password } = orThrow(planAcceptance(input));
    if (await tx.user.findUnique({ where: { email: invitation.email }, select: { id: true } })) {
      throw new TreasuryError(['Ese correo ya tiene una cuenta en Alfolí.']);
    }
    const passwordHash = await hashPassword(password);
    const { count } = await tx.invitation.updateMany({
      where: { id: invitation.id, acceptedAt: null },
      data: { acceptedAt: new Date() },
    });
    if (count !== 1) throw new TreasuryError([UNUSABLE]);

    const userId = randomUUID();
    const membershipId = randomUUID();
    await orTaken('Ese correo ya tiene una cuenta en Alfolí.', () =>
      tx.user.create({
        data: {
          id: userId,
          name,
          email: invitation.email,
          accounts: { create: { id: randomUUID(), accountId: userId, providerId: 'credential', password: passwordHash } },
        },
      }),
    );
    await tx.membership.create({
      data: { id: membershipId, churchId: invitation.churchId, userId, role: invitation.role },
    });
    await tx.auditLog.create({
      data: {
        id: randomUUID(),
        churchId: invitation.churchId,
        userId,
        action: 'invitation.accepted',
        entity: 'Membership',
        entityId: membershipId,
        after: { invitationId: invitation.id, role: invitation.role },
      },
    });
    return { userId, email: invitation.email };
  });
  if (!accepted) throw new TreasuryError([UNUSABLE]);
  return accepted;
}
