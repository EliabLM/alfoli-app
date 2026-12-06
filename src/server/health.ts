import type { Db } from './db';

export type Health = { ok: boolean; database: 'up' | 'down' };

const DEFAULT_TIMEOUT_MS = 3_000;

/** One trivial query through the app's own connection. */
export function pingDatabase(db: Db): Promise<unknown> {
  return db.$queryRaw`SELECT 1`;
}

/**
 * Health of the app: it answers and the database answers within the timeout.
 * The error never carries details: the endpoint is public.
 */
export async function checkHealth(ping: () => Promise<unknown>, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<Health> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('database timeout')), timeoutMs);
  });
  try {
    await Promise.race([ping(), timeout]);
    return { ok: true, database: 'up' };
  } catch {
    return { ok: false, database: 'down' };
  } finally {
    clearTimeout(timer);
  }
}
