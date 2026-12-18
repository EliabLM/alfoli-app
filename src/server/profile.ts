import { APIError } from 'better-auth/api';
import type { Rejection } from '@/domain/funds';
import { planPasswordChange, WRONG_CURRENT_PASSWORD, type PasswordChange, type PasswordErrors } from '@/domain/password';
import { isSameUserName, planUserName } from '@/domain/user-name';
import { writeAuditLog } from './audit';
import { auth } from './auth';
import type { Db } from './db';
import { inActiveChurchOf } from './treasury';

export type NameResult = { ok: true; name: string } | Rejection;

export async function changeName(db: Db, userId: string, typed: string): Promise<NameResult> {
  return inActiveChurchOf(db, userId, async ({ tx, churchId }) => {
    const [user] = await tx.$queryRaw<{ name: string }[]>`SELECT name FROM users WHERE id = ${userId} FOR UPDATE`;
    if (isSameUserName(user.name, typed)) return { ok: true as const, name: user.name };
    const plan = planUserName(typed);
    if (!plan.ok) return plan;
    await tx.user.update({ where: { id: userId }, data: { name: plan.name } });
    await writeAuditLog(tx, {
      churchId,
      userId,
      action: 'user.nameChanged',
      entity: 'User',
      entityId: userId,
      before: { name: user.name },
      after: { name: plan.name },
    });
    return plan;
  });
}

export type PasswordResult = { ok: true } | { ok: false; errors: PasswordErrors };

const WRONG_PASSWORD_CODES = ['INVALID_PASSWORD', 'PASSWORD_TOO_LONG'];

export async function changePassword(
  db: Db,
  request: { userId: string; headers: Headers },
  input: PasswordChange,
): Promise<PasswordResult> {
  const plan = planPasswordChange(input);
  if (!plan.ok) return plan;
  const { userId } = request;
  try {
    return await inActiveChurchOf(db, userId, async ({ tx, churchId }) => {
      await writeAuditLog(tx, { churchId, userId, action: 'user.passwordChanged', entity: 'User', entityId: userId });
      await auth.api.changePassword({
        body: { currentPassword: input.current, newPassword: input.next },
        headers: request.headers,
      });
      await auth.api.revokeOtherSessions({ headers: request.headers });
      return { ok: true as const };
    });
  } catch (error) {
    if (error instanceof APIError && WRONG_PASSWORD_CODES.includes(String(error.body?.code))) {
      return { ok: false, errors: { current: WRONG_CURRENT_PASSWORD } };
    }
    throw error;
  }
}
