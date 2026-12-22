import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Unsent } from '@/domain/unsent';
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
  setMemberActive,
  setMoneyAccountActive,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

let a: Church;
let owned: string;
let b: Church;
let general: string;
let memberId: string;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  owned = `${a.churchId}:${a.treasurerId}`;
  b = await makeChurch(db, 'Iglesia B');
  for (const { churchId } of [a, b]) await flags.set(owner, { key: 'offline-mode', enabled: true, churchId, operator: 'prueba' });
  general = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  memberId = (await createMember(db, a.treasurerId, { name: 'Familia Prueba Sinred', type: 'FAMILY' })).id;
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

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

describe('what the server refuses is not lost and does not stop what follows (issue 442)', () => {
  it('refuses with its reason an income to an account deactivated in the meantime, saves nothing, and still records what comes after', async () => {
    const accountId = await addAccount(a, 'Nequi de prueba');
    await setMoneyAccountActive(db, a.treasurerId, accountId, false);
    const first = tithe({ accountId, amount: '46.000' });
    const next = tithe({ amount: '20.000' });

    const refused = await receiveUnsent(db, a.treasurerId, first, owned);
    const recorded = await receiveUnsent(db, a.treasurerId, next, owned);

    expect(refused).toEqual({ sent: false, errors: ['La cuenta «Nequi de prueba» está desactivada: reactívela o elija otra.'] });
    expect(recorded).toEqual({ sent: true, entryId: expect.any(String) });
    expect((await getLedger(db, a.treasurerId)).rows.map(({ amount }) => amount)).toEqual([2_000_000n]);
    expect(await deviceTimes(a.churchId)).toHaveLength(1);
  });

  it('refuses with its reason an income of a member deactivated in the meantime', async () => {
    await setMemberActive(db, a.treasurerId, memberId, false);

    const answer = await receiveUnsent(db, a.treasurerId, tithe(), owned);

    expect(answer).toEqual({ sent: false, errors: ['El miembro «Familia Prueba Sinred» está inactivo: actívelo o elija otro.'] });
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
  });

  it('refuses the same refused item again with the same reason, until it is corrected', async () => {
    const accountId = await addAccount(a, 'Nequi de prueba');
    await setMoneyAccountActive(db, a.treasurerId, accountId, false);
    const item = tithe({ accountId });

    const first = await receiveUnsent(db, a.treasurerId, item, owned);
    const again = await receiveUnsent(db, a.treasurerId, item, owned);

    expect(again).toEqual(first);
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
  });

  it('records the corrected item once, with the same submission id, even if it is sent twice', async () => {
    const accountId = await addAccount(a, 'Nequi de prueba');
    await setMoneyAccountActive(db, a.treasurerId, accountId, false);
    const item = tithe({ accountId, amount: '46.000' });
    expect(await receiveUnsent(db, a.treasurerId, item, owned)).toMatchObject({ sent: false });
    const corrected: Unsent = { ...item, input: { ...item.input, accountId: a.cashId } };

    const first = await receiveUnsent(db, a.treasurerId, corrected, owned);
    const again = await receiveUnsent(db, a.treasurerId, corrected, owned);

    expect(first).toEqual({ sent: true, entryId: expect.any(String) });
    expect(again).toEqual(first);
    const { rows } = await getLedger(db, a.treasurerId);
    expect(rows).toMatchObject([{ id: first.sent && first.entryId, amount: 4_600_000n }]);
    expect(await deviceTimes(a.churchId)).toHaveLength(1);
  });

  it('keeps refusing everything with the status of the church while it is not active, so nothing is lost on the device', async () => {
    await withdraw(a.churchId);

    await expect(receiveUnsent(db, a.treasurerId, tithe(), owned)).rejects.toBeInstanceOf(NotAllowedError);
    await expect(receiveUnsent(db, a.treasurerId, tithe(), owned)).rejects.toBeInstanceOf(NotAllowedError);
  });
});
