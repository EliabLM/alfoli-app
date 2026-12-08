import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { nextCookies } from 'better-auth/next-js';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from '@/domain/church';
import { getDb } from './db';
import { parseTrustedProxies } from './trusted-proxies';

/**
 * Better Auth with email and password. There is no open sign up: users are
 * created by the onboarding script (scripts/create-church.ts).
 * Env: BETTER_AUTH_SECRET, BETTER_AUTH_URL and, only for E2E runs,
 * AUTH_SIGN_IN_MAX_ATTEMPTS (sign ins per minute and IP; default 5), and
 * AUTH_TRUSTED_PROXIES (see trusted-proxies.ts).
 */
const DEFAULT_SIGN_IN_MAX_ATTEMPTS = 5;

function signInMaxAttempts(): number {
  const value = Number(process.env.AUTH_SIGN_IN_MAX_ATTEMPTS);
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_SIGN_IN_MAX_ATTEMPTS;
}

export const auth = betterAuth({
  database: prismaAdapter(getDb(), { provider: 'postgresql' }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
    maxPasswordLength: MAX_PASSWORD_LENGTH,
  },
  // Not over HTTP: the password and the name are changed from Perfil
  // (src/server/profile.ts), which records them in the audit log and checks the
  // rule of the name. `auth.api` still offers both.
  disabledPaths: ['/change-password', '/update-user'],
  rateLimit: { customRules: { '/sign-in/email': { window: 60, max: signInMaxAttempts() } } },
  advanced: { ipAddress: { trustedProxies: parseTrustedProxies(process.env.AUTH_TRUSTED_PROXIES) } },
  telemetry: { enabled: false },
  plugins: [nextCookies()],
});
