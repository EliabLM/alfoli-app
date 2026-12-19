import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { church as makeChurch, type Church } from '@/test/church';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { withdrawalNoticeOf } from './church-withdrawal-notice';
import { createDb } from './db';
import { flags } from './flags';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

let a: Church;
let b: Church;

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

async function withdraw(church: Church): Promise<void> {
  const client = await ownerPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [church.churchId]);
    await client.query(`UPDATE churches SET status = 'WITHDRAWN', withdrawn_at = '2027-01-15T15:00:00-05:00'`);
    await client.query('COMMIT');
  } finally {
    client.release();
  }
}

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
});

describe('the notice when someone from a withdrawn church signs in', () => {
  it('is the sentence with the day of the deletion when the flag is on for the church', async () => {
    await withdraw(a);
    await flags.set(owner, { key: 'church-withdrawal', enabled: true, churchId: a.churchId, operator: 'test' });

    expect(await withdrawalNoticeOf(db, a.treasurerId)).toBe('Iglesia A ya no usa Alfolí. Sus datos se borran el 14 de febrero de 2027.');
    expect(await withdrawalNoticeOf(db, a.pastorId)).toBe('Iglesia A ya no usa Alfolí. Sus datos se borran el 14 de febrero de 2027.');
  });

  it('is there when the flag is on for everyone', async () => {
    await withdraw(a);
    await flags.set(owner, { key: 'church-withdrawal', enabled: true, operator: 'test' });

    expect(await withdrawalNoticeOf(db, a.treasurerId)).toContain('Iglesia A ya no usa Alfolí.');
  });

  it('is nothing with the flag off: the withdrawn screen already says it', async () => {
    await withdraw(a);

    expect(await withdrawalNoticeOf(db, a.treasurerId)).toBeNull();
  });

  it('is nothing for a church that is active, and the flag of another church does not count', async () => {
    await flags.set(owner, { key: 'church-withdrawal', enabled: true, churchId: a.churchId, operator: 'test' });
    await withdraw(b);

    expect(await withdrawalNoticeOf(db, a.treasurerId)).toBeNull();
    expect(await withdrawalNoticeOf(db, b.treasurerId)).toBeNull();
  });

  it('is nothing for a user without a church', async () => {
    expect(await withdrawalNoticeOf(db, 'nadie')).toBeNull();
  });
});
