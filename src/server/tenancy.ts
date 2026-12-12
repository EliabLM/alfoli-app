import type { Db } from './db';

export type Tx = Parameters<Parameters<Db['$transaction']>[0]>[0];

export async function enterChurch(tx: Tx, churchId: string): Promise<void> {
  await tx.$executeRaw`SELECT set_config('app.church_id', ${churchId}, true)`;
}

export function asUser<T>(db: Db, userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.user_id', ${userId}, true)`;
    return fn(tx);
  });
}
