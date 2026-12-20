import type { BetterAuthPlugin } from 'better-auth';

const CLOSED = ['/request-password-reset', '/reset-password'];

const isClosed = (path: string) => CLOSED.some((closed) => path === closed || path.startsWith(`${closed}/`));

export const closedAuthRoutes = () =>
  ({
    id: 'closed-auth-routes',
    async onRequest(request, ctx) {
      const basePath = new URL(ctx.baseURL).pathname.replace(/\/+$/, '');
      const path = new URL(request.url).pathname.slice(basePath.length).replace(/\/+$/, '');
      if (isClosed(path)) return { response: new Response('Not Found', { status: 404 }) };
    },
  }) satisfies BetterAuthPlugin;
