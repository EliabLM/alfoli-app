import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/prisma/client';

export type Db = PrismaClient;

/** A Prisma client over node-postgres. */
export function createDb(connectionString: string): Db {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

const globalForDb = globalThis as unknown as { alfoliDb?: Db };

/**
 * The app's client. It connects with DATABASE_URL_APP, a role that does not
 * own the tables, so forced RLS always applies. Cached on globalThis so hot
 * reload in development does not open a new pool each time.
 */
export function getDb(): Db {
  if (!globalForDb.alfoliDb) {
    const url = process.env.DATABASE_URL_APP;
    if (!url) throw new Error('DATABASE_URL_APP is not set');
    globalForDb.alfoliDb = createDb(url);
  }
  return globalForDb.alfoliDb;
}
