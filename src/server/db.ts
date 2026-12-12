import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@/generated/prisma/client';

export type Db = PrismaClient;

export function createDb(connectionString: string): Db {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString, options: '-c TimeZone=UTC' }) });
}

const globalForDb = globalThis as unknown as { alfoliDb?: Db };

export function getDb(): Db {
  globalForDb.alfoliDb ??= createDb(process.env.DATABASE_URL_APP ?? '');
  return globalForDb.alfoliDb;
}
