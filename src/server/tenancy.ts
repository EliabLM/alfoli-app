import type { Db } from './db';

/** Transaction client: what the callbacks below receive. */
export type Tx = Parameters<Parameters<Db['$transaction']>[0]>[0];

/**
 * Switches an open transaction to one church: from here on RLS lets through
 * only its rows. Every read or write of church data runs after this call.
 */
export async function enterChurch(tx: Tx, churchId: string): Promise<void> {
  await tx.$executeRaw`SELECT set_config('app.church_id', ${churchId}, true)`;
}

/**
 * Runs fn in a transaction where RLS lets through only the memberships of a
 * signed-in user, before a church is chosen.
 */
export function asUser<T>(db: Db, userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.user_id', ${userId}, true)`;
    return fn(tx);
  });
}
