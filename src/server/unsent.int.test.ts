import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Unsent, UnsentIncome } from '@/domain/unsent';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { addAccount, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import { flags } from './flags';
import {
  createFund,
  createLineItem,
  createMember,
  createMinistry,
  getAuditEntry,
  getFundLedger,
  getLedger,
  listAuditLog,
  listFunds,
  NotAllowedError,
  receiveUnsent,
  recordIncome,
  setFundActive,
  setMinistryActive,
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
    const item = tithe() as UnsentIncome;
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

describe('receiving expenses, account transfers and outflows recorded without connection (issue 438)', () => {
  let ministryId: string;
  let lineItemId: string;
  let fundId: string;

  beforeEach(async () => {
    ministryId = (await createMinistry(db, a.treasurerId, { name: 'Escuela dominical' })).id;
    lineItemId = (await createLineItem(db, a.treasurerId, { name: 'Servicios' })).id;
    fundId = (await createFund(db, a.treasurerId, { name: 'Protemplo' })).id;
  });

  const base = (deviceAt = new Date('2026-12-20T15:10:00Z')) => ({ submissionId: randomUUID(), deviceAt, appVersion: 'build-prueba' });

  const expense = (extra: Partial<Extract<Unsent, { kind: 'EXPENSE' }>['input']> = {}, deviceAt?: Date): Unsent => ({
    kind: 'EXPENSE',
    ...base(deviceAt),
    input: {
      date: '2026-12-20',
      concept: 'Refrigerio de la escuela',
      amount: '38.000',
      fundId: general,
      accountId: a.cashId,
      memberId: '',
      incomeClass: '',
      ministryId,
      lineItemId,
      relatedParty: false,
      ...extra,
    },
  });

  const accountTransfer = (extra: Partial<Extract<Unsent, { kind: 'ACCOUNT_TRANSFER' }>['input']> = {}): Unsent => ({
    kind: 'ACCOUNT_TRANSFER',
    ...base(new Date('2026-12-20T15:20:00Z')),
    input: { date: '2026-12-20', concept: '', amount: '200.000', fundId: general, fromAccountId: a.cashId, toAccountId: a.nequiId, ...extra },
  });

  const outflow = (extra: Partial<Extract<Unsent, { kind: 'OUTFLOW' }>['input']> = {}): Unsent => ({
    kind: 'OUTFLOW',
    ...base(new Date('2026-12-20T15:30:00Z')),
    input: { fundId, date: '2026-12-20', concept: 'Compra de pintura', amount: '90.000', ...extra },
  });

  const loggedTimes = (churchId: string, action: string) =>
    asApp({ churchId }, async (client) =>
      (await client.query(`SELECT user_id AS "userId", device_at AS "deviceAt" FROM audit_logs WHERE action = $1 ORDER BY seq`, [action])).rows,
    );

  it('records an expense with the rules of today, once, and logs the device time', async () => {
    const item = expense({ relatedParty: true });

    const first = await receive(a, a.treasurerId, item);
    const again = await receive(a, a.treasurerId, item);

    expect(first).toEqual({ sent: true, entryId: expect.any(String) });
    expect(again).toEqual(first);
    const { rows } = await getLedger(db, a.treasurerId);
    expect(rows).toMatchObject([{ id: first.sent && first.entryId, type: 'EXPENSE', concept: 'Refrigerio de la escuela', amount: 3_800_000n, relatedParty: true }]);
    expect(await loggedTimes(a.churchId, 'entry.created')).toEqual([{ userId: a.treasurerId, deviceAt: new Date('2026-12-20T15:10:00Z') }]);
  });

  it('refuses an expense with its reason when the ministry is deactivated, and saves nothing', async () => {
    await setMinistryActive(db, a.treasurerId, ministryId, false);

    const answer = await receive(a, a.treasurerId, expense());

    expect(answer).toEqual({ sent: false, errors: ['El ministerio «Escuela dominical» está inactivo: actívelo o elija otro.'] });
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
  });

  it('refuses an expense from a set-aside fund: that is an outflow', async () => {
    const answer = await receive(a, a.treasurerId, expense({ fundId }));

    expect(answer.sent).toBe(false);
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
  });

  it('records an account transfer once, between its two accounts', async () => {
    const item = accountTransfer();

    const first = await receive(a, a.treasurerId, item);
    const again = await receive(a, a.treasurerId, item);

    expect(first).toEqual({ sent: true, entryId: expect.any(String) });
    expect(again).toEqual(first);
    const { rows } = await getLedger(db, a.treasurerId);
    expect(rows).toMatchObject([{ id: first.sent && first.entryId, type: 'ACCOUNT_TRANSFER', concept: 'Traslado entre cuentas', amount: 20_000_000n }]);
    expect(await loggedTimes(a.churchId, 'entry.created')).toEqual([{ userId: a.treasurerId, deviceAt: new Date('2026-12-20T15:20:00Z') }]);
  });

  it('refuses a transfer to the same account, and saves nothing', async () => {
    const answer = await receive(a, a.treasurerId, accountTransfer({ toAccountId: a.cashId }));

    expect(answer).toEqual({ sent: false, errors: ['La cuenta de origen y la de destino deben ser distintas.'] });
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
  });

  it('records an outflow of a set-aside fund once, in the libro del fondo, and logs the device time', async () => {
    const item = outflow();

    const first = await receive(a, a.treasurerId, item);
    const again = await receive(a, a.treasurerId, item);

    expect(first).toEqual({ sent: true, entryId: expect.any(String) });
    expect(again).toEqual(first);
    const book = await getFundLedger(db, a.treasurerId, fundId);
    expect(book?.rows).toMatchObject([{ id: first.sent && first.entryId, source: 'OUTFLOW', concept: 'Compra de pintura', out: 9_000_000n }]);
    expect(book?.balance).toBe(-9_000_000n);
    expect(await loggedTimes(a.churchId, 'outflow.created')).toEqual([{ userId: a.treasurerId, deviceAt: new Date('2026-12-20T15:30:00Z') }]);
  });

  it('refuses an outflow of a deactivated fund and one of the fund General, with their reasons', async () => {
    expect(await receive(a, a.treasurerId, outflow({ fundId: general }))).toEqual({
      sent: false,
      errors: ['El fondo General no tiene salidas: lo que sale de él es un gasto del libro.'],
    });
    await setFundActive(db, a.treasurerId, fundId, false);
    expect(await receive(a, a.treasurerId, outflow())).toEqual({
      sent: false,
      errors: ['El fondo «Protemplo» está desactivado: reactívelo para registrar salidas.'],
    });
    expect((await getFundLedger(db, a.treasurerId, fundId))?.rows).toEqual([]);
  });

  it('refuses all three for a pastor, for another session and for a church without the flag', async () => {
    for (const item of [expense(), accountTransfer(), outflow()]) {
      await expect(receive(a, a.pastorId, item)).rejects.toBeInstanceOf(NotAllowedError);
      await expect(receive(a, a.treasurerId, item, ownerOf(b, b.treasurerId))).rejects.toBeInstanceOf(NotAllowedError);
    }
    await flags.set(owner, { key: 'offline-mode', enabled: false, churchId: a.churchId, operator: 'prueba' });
    await expect(receive(a, a.treasurerId, outflow())).rejects.toBeInstanceOf(NotAllowedError);
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
    expect((await getFundLedger(db, a.treasurerId, fundId))?.rows).toEqual([]);
  });

  it('does not let another church see what was recorded', async () => {
    await receive(a, a.treasurerId, expense());
    await receive(a, a.treasurerId, outflow());

    expect((await getLedger(db, b.treasurerId)).rows).toEqual([]);
    expect(await getFundLedger(db, b.treasurerId, fundId)).toBeNull();
  });
});
