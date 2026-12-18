import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church, type Church } from '@/test/church';
import { createDb } from './db';
import { NOT_WRITES, treasuryWrites } from '@/test/treasury-writes';
import * as treasury from './treasury';
import { NotAllowedError } from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

let a: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await church(db, 'Iglesia A');
});

const WRITES = treasuryWrites(db);

describe('the pastor only reads', () => {
  it('has every export of the treasury service classified as a read or as a write', () => {
    const exported = Object.keys(treasury).filter((name) => typeof (treasury as Record<string, unknown>)[name] === 'function');

    const unclassified = exported.filter((name) => !(name in WRITES) && !NOT_WRITES.has(name));

    expect(unclassified).toEqual([]);
  });

  it.each(Object.keys(WRITES))('%s refuses the pastor and leaves no trace', async (name) => {
    const entriesBefore = (await ownerPool.query('SELECT count(*)::int AS n FROM entries')).rows[0].n;

    await expect(WRITES[name](a.pastorId)).rejects.toBeInstanceOf(NotAllowedError);

    expect((await ownerPool.query('SELECT count(*)::int AS n FROM entries')).rows[0].n).toBe(entriesBefore);
    expect(await auditLog(a.churchId)).toEqual([]);
  });

  it('lets the pastor read what the treasurer reads', async () => {
    const [funds, members, ledger, team, audit] = await Promise.all([
      treasury.listFunds(db, a.pastorId),
      treasury.listMembers(db, a.pastorId),
      treasury.getLedger(db, a.pastorId),
      treasury.listTeam(db, a.pastorId),
      treasury.listAuditLog(db, a.pastorId),
    ]);

    expect(funds).toEqual(await treasury.listFunds(db, a.treasurerId));
    expect(members).toEqual(await treasury.listMembers(db, a.treasurerId));
    expect(ledger).toEqual(await treasury.getLedger(db, a.treasurerId));
    expect(team.people).toHaveLength(2);
    expect(audit).toEqual(await treasury.listAuditLog(db, a.treasurerId));
  });
});
