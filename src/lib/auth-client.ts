import { createAuthClient } from 'better-auth/react';

/** Browser side of Better Auth: talks to /api/auth/*. */
export const authClient = createAuthClient();
