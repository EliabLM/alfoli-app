import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Unsent, UnsentIncome } from '@/domain/unsent';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { addAccount, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import { flags } from './flags';
import {
  createMember,
  getAuditEntry,
  getLedger,
  listAuditLog,
  listFunds,
  NotAllowedError,
  receiveUnsent,
  recordIncome,
  setMoneyAccountActive,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

let a: Church;
let b: Church;
let general: string;
let memberId: string;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  for (const { churchId } of [a, b]) await flags.set(owner, { key: 'offline-mode', enabled: true, churchId, operator: 'prueba' });
  general = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  memberId = (await createMember(db, a.treasurerId, { name: 'Familia Prueba Sinred', type: 'FAMILY' })).id;
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

const ownerOf = (church: Church, userId: string) => `${church.churchId}:${userId}`;

const receive = (church: Church, userId: string, item: Unsent, owner = ownerOf(church, userId)) => receiveUnsent(db, userId, item, owner);

const tithe = (extra: Partial<Unsent['input']> = {}, deviceAt = new Date('2026-12-20T14:40:00Z')): Unsent => ({
  kind: 'INCOME',
  submissionId: randomUUID(),
  deviceAt,
  appVersion: 'build-prueba',
  input: { date: '2026-12-20', concept: '', amount: '120.000', fundId: general, incomeClass: 'TITHE', accountId: a.cashId, memberId, ...extra },
});

async function withdraw(churchId: string) {
  const client = await ownerPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
    await client.query(`UPDATE churches SET status = 'WITHDRAWN', withdrawn_at = now() WHERE id = $1`, [churchId]);
    await client.query('COMMIT');
  } finally {
    client.release();
  }
}

const deviceTimes = (churchId: string) =>
  asApp({ churchId }, async (client) =>
    (await client.query(`SELECT action, entity_id AS "entityId", user_id AS "userId", device_at AS "deviceAt" FROM audit_logs WHERE action = 'entry.created' ORDER BY seq`))
      .rows,
  );

describe('receiving what was recorded without connection (issue 437)', () => {
  it('records the income with the rules of today and logs the device time, by the person of the session', async () => {
    const item = tithe();

    const answer = await receive(a, a.treasurerId, item);

    expect(answer).toEqual({ sent: true, entryId: expect.any(String) });
    const { rows } = await getLedger(db, a.treasurerId);
    expect(rows).toMatchObject([{ id: answer.sent && answer.entryId, concept: 'Diezmo', amount: 12_000_000n, memberName: 'Familia Prueba Sinred' }]);
    expect(await deviceTimes(a.churchId)).toEqual([
      { action: 'entry.created', entityId: rows[0].id, userId: a.treasurerId, deviceAt: new Date('2026-12-20T14:40:00Z') },
    ]);
  });

  it('gives back what was saved when the same submission arrives again, and records it once', async () => {
    const item = tithe();

    const first = await receive(a, a.treasurerId, item);
    const again = await receive(a, a.treasurerId, { ...item, deviceAt: new Date('2026-12-20T15:00:00Z') });

    expect(again).toEqual(first);
    expect((await getLedger(db, a.treasurerId)).rows).toHaveLength(1);
    expect(await deviceTimes(a.churchId)).toHaveLength(1);
  });

  it('records once when the first send did arrive and the retry comes from Sin enviar (issue 441)', async () => {
    const item = tithe();
    const arrived = await recordIncome(db, a.treasurerId, { ...item.input, submissionId: item.submissionId });

    const retry = await receive(a, a.treasurerId, item);

    expect(retry).toEqual({ sent: true, entryId: arrived.id });
    const { rows } = await getLedger(db, a.treasurerId);
    expect(rows).toMatchObject([{ id: arrived.id, concept: 'Diezmo', amount: 12_000_000n }]);
    expect(await deviceTimes(a.churchId)).toHaveLength(1);
  });

  it('records them in the order they arrive', async () => {
    const items = [tithe({ amount: '10.000' }), tithe({ incomeClass: 'OFFERING', memberId: '', concept: 'Ofrenda del culto', amount: '20.000' }), tithe({ anonymous: true, memberId: '', amount: '30.000' })];

    for (const item of items) await receive(a, a.treasurerId, item);

    expect((await getLedger(db, a.treasurerId)).rows.map(({ amount }) => amount)).toEqual([1_000_000n, 2_000_000n, 3_000_000n]);
  });

  it('refuses with its reason what the rules of today refuse, and saves nothing', async () => {
    const accountId = await addAccount(a, 'Daviplata de prueba');
    await setMoneyAccountActive(db, a.treasurerId, accountId, false);

    const answer = await receive(a, a.treasurerId, tithe({ accountId }));

    expect(answer).toEqual({ sent: false, errors: ['La cuenta «Daviplata de prueba» está desactivada: reactívela o elija otra.'] });
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
  });

  it('refuses it for a pastor, for a church without the flag and for a church that is not active', async () => {
    await expect(receive(a, a.pastorId, tithe())).rejects.toBeInstanceOf(NotAllowedError);

    await flags.set(owner, { key: 'offline-mode', enabled: false, churchId: a.churchId, operator: 'prueba' });
    await expect(receive(a, a.treasurerId, tithe())).rejects.toBeInstanceOf(NotAllowedError);
    await flags.set(owner, { key: 'offline-mode', enabled: true, churchId: a.churchId, operator: 'prueba' });

    await withdraw(a.churchId);
    await expect(receive(a, a.treasurerId, tithe())).rejects.toBeInstanceOf(NotAllowedError);
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
  });

  it('refuses what this version of the app no longer reads', async () => {
    const answer = await receive(a, a.treasurerId, { ...tithe(), kind: 'SOMETHING_ELSE' } as unknown as Unsent);

    expect(answer).toEqual({ sent: false, errors: ['La app se actualizó: revise y envíe otra vez.'] });
  });

  it('shows in the Bitácora both times, and nothing of it to another church', async () => {
    await receive(a, a.treasurerId, tithe({}, new Date('2026-12-20T14:40:00Z')));

    const [row] = (await listAuditLog(db, a.pastorId)).rows;
    expect(row).toMatchObject({ action: 'entry.created', deviceAt: new Date('2026-12-20T14:40:00Z') });
    expect(await getAuditEntry(db, a.pastorId, row.id)).toMatchObject({ deviceAt: new Date('2026-12-20T14:40:00Z') });
    expect((await listAuditLog(db, b.pastorId)).rows.some(({ action }) => action === 'entry.created')).toBe(false);
    expect((await getLedger(db, b.treasurerId)).rows).toEqual([]);
  });

  it('leaves the device time empty for what was recorded with connection', async () => {
    await recordIncome(db, a.treasurerId, (tithe() as UnsentIncome).input);

    expect((await deviceTimes(a.churchId))[0].deviceAt).toBeNull();
    expect((await listAuditLog(db, a.pastorId)).rows[0]).toMatchObject({ deviceAt: null });
  });
});

describe('what belongs to another person is never received (issue 445)', () => {
  it('refuses an item whose owner is another person of the same church, and saves nothing', async () => {
    await expect(receive(a, a.treasurerId, tithe(), ownerOf(a, a.pastorId))).rejects.toBeInstanceOf(NotAllowedError);

    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
    expect(await deviceTimes(a.churchId)).toEqual([]);
  });

  it('refuses an item whose owner is of another church, as when someone else signs in on that browser', async () => {
    await expect(receive(b, b.treasurerId, tithe(), ownerOf(a, a.treasurerId))).rejects.toBeInstanceOf(NotAllowedError);
    await expect(receive(a, a.treasurerId, tithe(), ownerOf(b, b.treasurerId))).rejects.toBeInstanceOf(NotAllowedError);

    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
    expect((await getLedger(db, b.treasurerId)).rows).toEqual([]);
  });

  it('refuses an item with no owner', async () => {
    await expect(receive(a, a.treasurerId, tithe(), '')).rejects.toBeInstanceOf(NotAllowedError);
  });

  it('still receives what is of the person of the session after another one was refused', async () => {
    const item = tithe();
    await expect(receive(b, b.treasurerId, item, ownerOf(a, a.treasurerId))).rejects.toBeInstanceOf(NotAllowedError);

    expect(await receive(a, a.treasurerId, item)).toEqual({ sent: true, entryId: expect.any(String) });
  });
});
