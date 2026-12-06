import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { nextCookies } from 'better-auth/next-js';
import { MIN_PASSWORD_LENGTH } from '@/domain/church';
import { getDb } from './db';

/**
 * Better Auth with email and password. There is no open sign up: users are
 * created by the onboarding script (scripts/create-church.ts).
 * Env: BETTER_AUTH_SECRET and BETTER_AUTH_URL.
 */
export const auth = betterAuth({
  database: prismaAdapter(getDb(), { provider: 'postgresql' }),
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: MIN_PASSWORD_LENGTH },
  telemetry: { enabled: false },
  plugins: [nextCookies()],
});
