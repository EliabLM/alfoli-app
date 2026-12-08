import { APIError } from 'better-auth/api';
import { planPasswordChange, WRONG_CURRENT_PASSWORD, type PasswordChange, type PasswordErrors } from '@/domain/password';
import { writeAuditLog } from './audit';
import { auth } from './auth';
import type { Db } from './db';
import { inChurchOf } from './treasury';

/**
 * What a user changes about themselves (spec #79). Not a treasury write: the
 * pastor does it too, only to their own account.
 */

export type PasswordResult = { ok: true } | { ok: false; errors: PasswordErrors };

/** What Better Auth answers when the current password is not the one; the new one was already checked. */
const WRONG_PASSWORD_CODES = ['INVALID_PASSWORD', 'PASSWORD_TOO_LONG'];

/**
 * Changes the password of the signed-in user (stories 11 to 13 and 22).
 * `request.headers` are the ones of their request: Better Auth reads the session
 * there, keeps it and closes every other one. It is not done with the
 * `revokeOtherSessions` of the change: that one replaces this session too, and
 * the page that Next draws again after the action would still read the old cookie
 * and send the user to the login.
 *
 * Better Auth writes with a connection of its own, so the audit entry cannot
 * share its transaction. It is written first and the change runs before the
 * commit: a rejected change rolls the entry back.
 */
export async function changePassword(
  db: Db,
  request: { userId: string; headers: Headers },
  input: PasswordChange,
): Promise<PasswordResult> {
  const plan = planPasswordChange(input);
  if (!plan.ok) return plan;
  const { userId } = request;
  try {
    return await inChurchOf(db, userId, async ({ tx, churchId }) => {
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
