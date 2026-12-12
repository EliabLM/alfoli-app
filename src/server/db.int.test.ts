import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { church } from '@/test/church';
import { createDb } from './db';

const db = createDb(process.env.DATABASE_URL_APP!);

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

beforeEach(resetDatabase);

describe('createDb', () => {
  it('reads and compares instants as they are, whatever time zone the database is set to', async () => {
    const before = new Date(Date.now() - 60_000);
    const { churchId, treasurerId } = await church(db, 'Iglesia A');

    const [session] = await db.$queryRaw<{ TimeZone: string }[]>`SHOW TIME ZONE`;
    const rows = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.user_id', ${treasurerId}, true), set_config('app.church_id', ${churchId}, true)`;
      return tx.auditLog.findMany({ where: { createdAt: { gte: before, lt: new Date(Date.now() + 60_000) } } });
    });

    expect(session.TimeZone).toBe('UTC');
    expect(rows.map((row) => row.action)).toEqual(['church.created']);
  });
});
