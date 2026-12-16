import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthEndpoint } from 'better-auth/api';

export const sessionRenewal = () =>
  ({
    id: 'session-renewal',
    endpoints: {
      renewSession: createAuthEndpoint('/renew-session', { method: 'POST', requireHeaders: true }, async (ctx) => {
        const { secret, authCookies, adapter, internalAdapter, sessionConfig } = ctx.context;
        const { name, attributes } = authCookies.sessionToken;
        const token = await ctx.getSignedCookie(name, secret);
        if (!token) throw new APIError('UNAUTHORIZED');

        const found = await internalAdapter.findSession(token);
        const now = new Date();
        if (!found || found.session.expiresAt <= now) throw new APIError('UNAUTHORIZED');

        const lifetime = sessionConfig.expiresIn * 1000;
        const dueUntil = new Date(now.getTime() + lifetime - sessionConfig.updateAge * 1000);
        const due = found.session.expiresAt <= dueUntil;
        let { expiresAt } = found.session;
        if (due) {
          await adapter.updateMany({
            model: 'session',
            where: [
              { field: 'token', value: token },
              { field: 'expiresAt', operator: 'gt', value: new Date() },
              { field: 'expiresAt', operator: 'lte', value: dueUntil },
            ],
            update: { expiresAt: new Date(now.getTime() + lifetime), updatedAt: now },
          });
          const current = await internalAdapter.findSession(token);
          if (!current || current.session.expiresAt <= new Date()) throw new APIError('UNAUTHORIZED');
          expiresAt = current.session.expiresAt;
        }
        const maxAge = Math.round((expiresAt.getTime() - now.getTime()) / 1000);
        await ctx.setSignedCookie(name, token, secret, { ...attributes, maxAge });
        return ctx.json({ ok: true });
      }),
    },
  }) satisfies BetterAuthPlugin;
