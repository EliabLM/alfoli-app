import { EMAIL_TAKEN_MESSAGE, planChurchSignup, type ChurchSignupInput, type SignupField } from '@/domain/church-signup';
import { createAttemptLimiter, type AttemptLimiter } from './attempt-limit';
import { createChurch, EmailTakenError } from './churches';
import type { Db } from './db';
import { flags } from './flags';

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

const DEFAULT_MAX_ATTEMPTS = 5;
const WINDOW_MS = 60 * 60 * 1000;

function maxAttempts(): number {
  const value = Number(process.env.SIGNUP_MAX_ATTEMPTS);
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_MAX_ATTEMPTS;
}

const globalForLimiter = globalThis as unknown as { alfoliSignupLimiter?: AttemptLimiter };

function signupLimiter(): AttemptLimiter {
  globalForLimiter.alfoliSignupLimiter ??= createAttemptLimiter({ max: maxAttempts(), windowMs: WINDOW_MS });
  return globalForLimiter.alfoliSignupLimiter;
}

export async function registerChurch(
  db: Db,
  input: ChurchSignupInput,
  context: SignupContext,
): Promise<{ churchId: string; userId: string; email: string }> {
  await flags.requirePublic(db, 'church-signup');
  const plan = planChurchSignup(input);
  if (!plan.ok) throw new SignupError(plan.errors, plan.fields);

  const verdict = (context.limiter ?? signupLimiter()).hit(context.ip);
  if (!verdict.allowed) throw new TooManyAttemptsError(verdict.retryAfterSeconds);

  try {
    const { churchId, userId } = await createChurch(db, plan.church, {
      signup: { types: plan.types, representsChurch: plan.representsChurch },
    });
    return { churchId, userId, email: plan.church.treasurer.email.trim().toLowerCase() };
  } catch (error) {
    if (error instanceof EmailTakenError) throw new SignupError([EMAIL_TAKEN_MESSAGE], { email: EMAIL_TAKEN_MESSAGE });
    throw error;
  }
}
