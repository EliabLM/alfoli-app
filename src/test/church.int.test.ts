import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createDb } from '@/server/db';
import { auditLog, church as makeChurch, type Church } from './church';
import { appPool, asApp, ownerPool, resetDatabase } from './db';

const db = createDb(process.env.DATABASE_URL_APP!);

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

let a: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
});

describe('auditLog (test helper)', () => {
  it('returns the entries of one transaction in the order they were written, whatever their ids', async () => {
    // Same transaction → same created_at; the ids go against the writing order on purpose.
    await asApp({ churchId: a.churchId }, async (client) => {
      for (const [id, action] of [
        ['ffffffff-ffff-4fff-8fff-ffffffffffff', 'test.first'],
        ['00000000-0000-4000-8000-000000000000', 'test.second'],
      ]) {
        await client.query(
          `INSERT INTO audit_logs (id, church_id, user_id, action, entity, entity_id) VALUES ($1, $2, $3, $4, 'Church', $2)`,
          [id, a.churchId, a.treasurerId, action],
        );
      }
    });

    expect((await auditLog(a.churchId)).map((entry) => entry.action)).toEqual(['test.first', 'test.second']);
  });
});
