import type { ChurchSignupInput, SignupField } from '@/domain/church-signup';
import type { AttemptLimiter } from './attempt-limit';
import type { Db } from './db';

export class SignupError extends Error {
  constructor(
    readonly errors: string[],
    readonly fields: Partial<Record<SignupField, string>> = {},
  ) {
    super(errors.join(' '));
    this.name = 'SignupError';
  }
}

export class TooManyAttemptsError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super('Demasiados intentos.');
    this.name = 'TooManyAttemptsError';
  }
}

export type SignupContext = { ip: string; limiter?: AttemptLimiter };

export async function registerChurch(
  db: Db,
  input: ChurchSignupInput,
  context: SignupContext,
): Promise<{ churchId: string; userId: string; email: string }> {
  void db;
  void input;
  void context;
  throw new Error('pendiente');
}
