import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import {
  isResetLinkUsable,
  planNewPassword,
  planResetRequest,
  resetLinkExpiry,
  type NewPasswordErrors,
} from '@/domain/password-reset';
import { normalizeEmail } from '@/domain/team';
import { writeAuditLog, writeSystemAuditLog } from './audit';
import { createAttemptLimiter, maxAttemptsFrom, type AttemptLimiter } from './attempt-limit';
import { findChurchOfUser } from './churches';
import type { Db } from './db';
import { flags } from './flags';
import type { Mailer } from './mailer';
import { passwordChangedMail, resetLinkMail } from './password-reset-mail';
import { enterChurch, type Tx } from './tenancy';

export type ResetLimits = { byEmail: AttemptLimiter; byIp: AttemptLimiter };

export type ResetDeps = {
  mailer: Mailer;
  appUrl: string;
  ip: string;
  limits?: ResetLimits;
  defer: (task: () => Promise<void>) => void;
  now?: () => Date;
};

export type NoticeDeps = Pick<ResetDeps, 'mailer' | 'defer'> & { contactEmail: string | null };

export type RequestAnswer = { ok: true } | { ok: false; error: string };

export type IssuedLink =
  | { ok: true; userId: string; email: string; name: string; token: string; expiresAt: Date }
  | { ok: false; reason: 'no-account' | 'withdrawn' };

const IDENTIFIER_PREFIX = 'password-reset:';
const MAX_PER_EMAIL = 3;
const MAX_PER_IP = 10;
const LIMIT_WINDOW_MS = 60 * 60 * 1000;

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

const identifierOf = (token: string) => `${IDENTIFIER_PREFIX}${sha256(token)}`;

export const resetLinkUrl = (appUrl: string, token: string) => `${appUrl.replace(/\/+$/, '')}/clave-nueva/${token}`;

export function createResetLimits(env: Record<string, string | undefined> = process.env, now?: () => number): ResetLimits {
  const limiter = (value: string | undefined, fallback: number) =>
    createAttemptLimiter({ max: maxAttemptsFrom(value, fallback), windowMs: LIMIT_WINDOW_MS, now });
  return {
    byEmail: limiter(env.PASSWORD_RESET_MAX_ATTEMPTS_PER_EMAIL, MAX_PER_EMAIL),
    byIp: limiter(env.PASSWORD_RESET_MAX_ATTEMPTS_PER_IP, MAX_PER_IP),
  };
}

const globalForLimits = globalThis as unknown as { alfoliResetLimits?: ResetLimits };

function resetLimits(): ResetLimits {
  globalForLimits.alfoliResetLimits ??= createResetLimits();
  return globalForLimits.alfoliResetLimits;
}

function withinLimits(limits: ResetLimits, ip: string, email: string): boolean {
  return limits.byIp.hit(ip).allowed && limits.byEmail.hit(sha256(email)).allowed;
}

async function churchThatResets(db: Db, userId: string): Promise<string | null> {
  const church = await findChurchOfUser(db, userId);
  return church !== null && church.status !== 'WITHDRAWN' ? church.id : null;
}

async function accountThatResets(db: Db, email: string) {
  const user = await db.user.findUnique({ where: { email }, select: { id: true, email: true, name: true } });
  const church = user ? await findChurchOfUser(db, user.id) : null;
  if (!user || !church) return { ok: false, reason: 'no-account' } as const;
  if (church.status === 'WITHDRAWN') return { ok: false, reason: 'withdrawn' } as const;
  return { ok: true, user } as const;
}

export async function issueResetLink(
  db: Db,
  email: string,
  now: Date,
  record?: (tx: Tx, userId: string) => Promise<void>,
): Promise<IssuedLink> {
  const account = await accountThatResets(db, email);
  if (!account.ok) return account;
  const { user } = account;

  const token = randomBytes(32).toString('base64url');
  const expiresAt = resetLinkExpiry(now);
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`;
    await tx.verification.deleteMany({ where: { value: user.id, identifier: { startsWith: IDENTIFIER_PREFIX } } });
    await tx.verification.create({ data: { id: randomUUID(), identifier: identifierOf(token), value: user.id, expiresAt } });
    await record?.(tx, user.id);
  });
  return { ok: true, userId: user.id, email: user.email, name: user.name, token, expiresAt };
}

export type HandedLink =
  | { ok: true; url: string; email: string; expiresAt: Date; screenOpen: boolean }
  | { ok: false; reason: 'no-app-url' | 'no-account' | 'withdrawn' };

export async function handOutResetLink(
  owner: Db,
  request: { email: string; operator: string; appUrl: string },
  now: Date,
): Promise<HandedLink> {
  if (!request.appUrl) return { ok: false, reason: 'no-app-url' };
  const screenOpen = await flags.isPublicEnabled(owner, 'password-reset');
  const issued = await issueResetLink(owner, normalizeEmail(request.email), now, (tx, userId) =>
    writeSystemAuditLog(tx, { operator: request.operator, action: 'user.resetLinkIssued', entity: 'User', entityId: userId }),
  );
  if (!issued.ok) return issued;
  return { ok: true, url: resetLinkUrl(request.appUrl, issued.token), email: issued.email, expiresAt: issued.expiresAt, screenOpen };
}

function logFailure(event: string, error: unknown) {
  const detail = error instanceof Error ? { error: error.name, message: error.message } : { error: 'unknown' };
  console.error(JSON.stringify({ event, ...detail }));
}

export async function requestPasswordReset(db: Db, typedEmail: string, deps: ResetDeps): Promise<RequestAnswer> {
  await flags.requirePublic(db, 'password-reset');
  const plan = planResetRequest(typedEmail);
  if (!plan.ok) return plan;
  if (!withinLimits(deps.limits ?? resetLimits(), deps.ip, plan.email)) return { ok: true };

  const now = deps.now?.() ?? new Date();
  deps.defer(async () => {
    try {
      const issued = await issueResetLink(db, plan.email, now);
      if (!issued.ok) return;
      await deps.mailer.send(resetLinkMail({ to: issued.email, name: issued.name, url: resetLinkUrl(deps.appUrl, issued.token) }));
    } catch (error) {
      logFailure('password_reset_mail_failed', error);
    }
  });
  return { ok: true };
}

async function findLink(db: Db, token: string) {
  return db.verification.findFirst({ where: { identifier: identifierOf(token) }, select: { id: true, value: true, expiresAt: true } });
}

export async function resetLinkUsable(db: Db, token: string, now: Date): Promise<boolean> {
  await flags.requirePublic(db, 'password-reset');
  const link = await findLink(db, token);
  return link !== null && isResetLinkUsable(link, now) && (await churchThatResets(db, link.value)) !== null;
}

export type ResetAnswer = { ok: true } | { ok: false; errors: NewPasswordErrors } | { ok: false; unusable: true };

const UNUSABLE = { ok: false, unusable: true } as const;

export async function resetPassword(
  db: Db,
  input: { token: string; next: string; repeated: string },
  now: Date,
  notice: NoticeDeps,
): Promise<ResetAnswer> {
  await flags.requirePublic(db, 'password-reset');
  const plan = planNewPassword(input);
  if (!plan.ok) return plan;

  const link = await findLink(db, input.token);
  if (!link || !isResetLinkUsable(link, now)) return UNUSABLE;
  const userId = link.value;
  const churchId = await churchThatResets(db, userId);
  if (!churchId) return UNUSABLE;
  const passwordHash = await hashPassword(input.next);

  const changed = await db.$transaction(async (tx) => {
    const { count } = await tx.verification.deleteMany({ where: { id: link.id, expiresAt: { gt: now } } });
    if (count !== 1) return null;
    const updated = await tx.account.updateMany({ where: { userId, providerId: 'credential' }, data: { password: passwordHash } });
    if (updated.count === 0) {
      await tx.account.create({ data: { id: randomUUID(), userId, accountId: userId, providerId: 'credential', password: passwordHash } });
    }
    await tx.session.deleteMany({ where: { userId } });
    await enterChurch(tx, churchId);
    await writeAuditLog(tx, { churchId, userId, action: 'user.passwordReset', entity: 'User', entityId: userId });
    return tx.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, name: true } });
  });
  if (!changed) return UNUSABLE;

  notice.defer(async () => {
    try {
      await notice.mailer.send(passwordChangedMail({ to: changed.email, name: changed.name, at: now, contactEmail: notice.contactEmail }));
    } catch (error) {
      logFailure('password_changed_mail_failed', error);
    }
  });
  return { ok: true };
}
