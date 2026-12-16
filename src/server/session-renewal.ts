import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthEndpoint } from 'better-auth/api';

export const sessionRenewal = () =>
  ({
    id: 'session-renewal',
    endpoints: {
      renewSession: createAuthEndpoint('/renew-session', { method: 'POST', requireHeaders: true }, async (ctx) => {
        const { secret, authCookies, internalAdapter, sessionConfig } = ctx.context;
        const { name, attributes } = authCookies.sessionToken;
        const token = await ctx.getSignedCookie(name, secret);
        if (!token) throw new APIError('UNAUTHORIZED');

        const found = await internalAdapter.findSession(token);
        const now = new Date();
        if (!found || found.session.expiresAt <= now) throw new APIError('UNAUTHORIZED');

        const lifetime = sessionConfig.expiresIn * 1000;
        const due = found.session.expiresAt.getTime() - lifetime + sessionConfig.updateAge * 1000 <= now.getTime();
        let expiresAt = found.session.expiresAt;
        if (due) {
          expiresAt = new Date(now.getTime() + lifetime);
          await internalAdapter.updateSession(token, { expiresAt, updatedAt: now });
        }
        const maxAge = Math.round((expiresAt.getTime() - now.getTime()) / 1000);
        await ctx.setSignedCookie(name, token, secret, { ...attributes, maxAge });
        return ctx.json({ ok: true });
      }),
    },
  }) satisfies BetterAuthPlugin;
