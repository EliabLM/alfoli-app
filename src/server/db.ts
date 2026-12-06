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
 * own the tables, so forced RLS always applies. It does not connect until
 * the first query (`next build` imports this module without a database);
 * src/instrumentation.ts refuses to start the server without the variable.
 * Cached on globalThis so hot reload in development reuses one pool.
 */
export function getDb(): Db {
  globalForDb.alfoliDb ??= createDb(process.env.DATABASE_URL_APP ?? '');
  return globalForDb.alfoliDb;
}
