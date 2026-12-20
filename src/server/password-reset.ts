import type { NewPasswordErrors } from '@/domain/password-reset';
import type { Db } from './db';
import type { Mailer } from './mailer';

export type ResetDeps = { mailer: Mailer; appUrl: string; defer: (task: () => Promise<void>) => void; now?: () => Date };

export type RequestAnswer = { ok: true } | { ok: false; error: string };

export async function requestPasswordReset(db: Db, email: string, deps: ResetDeps): Promise<RequestAnswer> {
  void [db, email, deps];
  throw new Error('not implemented');
}

export async function resetLinkUsable(db: Db, token: string, now: Date): Promise<boolean> {
  void [db, token, now];
  throw new Error('not implemented');
}

export type ResetAnswer = { ok: true } | { ok: false; errors: NewPasswordErrors } | { ok: false; unusable: true };

export async function resetPassword(db: Db, input: { token: string; next: string; repeated: string }, now: Date): Promise<ResetAnswer> {
  void [db, input, now];
  throw new Error('not implemented');
}
