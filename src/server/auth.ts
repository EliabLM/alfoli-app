import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { nextCookies } from 'better-auth/next-js';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from '@/domain/church';
import { closedAuthRoutes } from './closed-auth-routes';
import { getDb } from './db';
import { sessionRenewal } from './session-renewal';
import { parseTrustedProxies } from './trusted-proxies';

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
  disabledPaths: ['/change-password', '/update-user'],
  session: { disableSessionRefresh: true },
  rateLimit: { customRules: { '/sign-in/email': { window: 60, max: signInMaxAttempts() } } },
  advanced: { ipAddress: { trustedProxies: parseTrustedProxies(process.env.AUTH_TRUSTED_PROXIES) } },
  telemetry: { enabled: false },
  plugins: [closedAuthRoutes(), sessionRenewal(), nextCookies()],
});
