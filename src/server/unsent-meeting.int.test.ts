import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Unsent } from '@/domain/unsent';
import type { MeetingPart } from '@/domain/unsent-meeting';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import { flags } from './flags';
import {
  closeReconciliation,
  getLedger,
  getReconciliations,
  listFunds,
  noteAttendees,
  noteCountedCash,
  noteRealMoney,
  openReconciliation,
  receiveUnsent,
  renameReconciliation,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

let a: Church;
let b: Church;
let general: string;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  for (const { churchId } of [a, b]) await flags.set(owner, { key: 'offline-mode', enabled: true, churchId, operator: 'prueba' });
  general = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

const receive = (item: Unsent, church = a) => receiveUnsent(db, church.treasurerId, item, `${church.churchId}:${church.treasurerId}`);

const deviceAt = new Date('2026-12-20T14:50:00Z');
const longAgo = new Date('2026-12-20T13:00:00Z');
const later = () => new Date(Date.now() + 60_000);

const meeting = (reconciliationId: string, part: MeetingPart, copyAt = longAgo): Unsent => ({
  kind: 'MEETING',
  submissionId: randomUUID(),
  deviceAt,
  appVersion: 'build-prueba',
  input: { ...part, reconciliationId, copyAt },
});

const tithe = (amount: string): Unsent => ({
  kind: 'INCOME',
  submissionId: randomUUID(),
  deviceAt,
  appVersion: 'build-prueba',
  input: { date: '2026-12-20', concept: '', amount, fundId: general, incomeClass: 'TITHE', accountId: a.cashId, memberId: '', anonymous: true },
});

const reconciliationRows = (churchId: string) =>
  asApp({ churchId }, async (client) => (await client.query(`SELECT id, status, title, counted_cash AS "countedCash" FROM reconciliations ORDER BY opened_at`)).rows);

const logs = (churchId: string, action: string) =>
  asApp({ churchId }, async (client) =>
    (
      await client.query(`SELECT entity_id AS "entityId", before, after, device_at AS "deviceAt" FROM audit_logs WHERE action = $1 ORDER BY seq`, [
        action,
      ])
    ).rows,
  );

describe('opening the reconciliation without connection (issue 443)', () => {
  it('opens it with the id and title the device gave it, at the device time', async () => {
    const id = randomUUID();

    expect(await receive(meeting(id, { part: 'OPEN', title: 'Reunión del domingo' }))).toEqual({ sent: true, entryId: id });

    expect(await reconciliationRows(a.churchId)).toEqual([{ id, status: 'OPEN', title: 'Reunión del domingo', countedCash: null }]);
    expect(await logs(a.churchId, 'reconciliation.opened')).toMatchObject([{ entityId: id, deviceAt }]);
  });

  it('joins the one already open from another device, and what was noted lands on it', async () => {
    const open = await openReconciliation(db, a.treasurerId);
    const id = randomUUID();

    expect(await receive(meeting(id, { part: 'OPEN', title: '' }))).toEqual({ sent: true, entryId: open.id });
    expect(await receive(meeting(id, { part: 'COUNTED_CASH', amount: '160.000' }))).toEqual({ sent: true, entryId: open.id });

    expect(await reconciliationRows(a.churchId)).toEqual([{ id: open.id, status: 'OPEN', title: open.title, countedCash: '160000.00' }]);
    expect(await logs(a.churchId, 'reconciliation.joined')).toMatchObject([{ entityId: open.id, after: { joinedId: id }, deviceAt }]);
  });

  it('opens it once when the same opening arrives again', async () => {
    const item = meeting(randomUUID(), { part: 'OPEN', title: '' });

    const first = await receive(item);
    const again = await receive(item);

    expect(again).toEqual(first);
    expect(await reconciliationRows(a.churchId)).toHaveLength(1);
  });

  it('keeps the title of the one already open unless the device wrote another', async () => {
    const open = await openReconciliation(db, a.treasurerId, new Date(), { title: 'Reunión del computador' });

    await receive(meeting(randomUUID(), { part: 'OPEN', title: '' }));
    expect((await reconciliationRows(a.churchId))[0]).toMatchObject({ title: 'Reunión del computador' });

    await receive(meeting(randomUUID(), { part: 'OPEN', title: 'Reunión del celular' }));
    expect((await reconciliationRows(a.churchId))[0]).toMatchObject({ id: open.id, title: 'Reunión del celular' });
  });

  it('refuses an opening whose id is already taken in another church, without trying again forever', { timeout: 10_000 }, async () => {
    const { id } = await openReconciliation(db, b.treasurerId);

    expect(await receive(meeting(id, { part: 'OPEN', title: '' }))).toEqual({ sent: false, errors: ['La conciliación no existe.'] });
    expect(await reconciliationRows(a.churchId)).toEqual([]);
    expect(await reconciliationRows(b.churchId)).toMatchObject([{ id, status: 'OPEN' }]);
  });
});

describe('each part noted without connection (issue 443)', () => {
  it('saves the title, the attendees, the counted cash and the real money, with the device time', async () => {
    const { id } = await openReconciliation(db, a.treasurerId);
    const copyAt = new Date();

    for (const part of [
      { part: 'TITLE', title: 'Reunión del domingo' },
      { part: 'ATTENDEES', attendeeIds: [a.treasurerId, a.pastorId] },
      { part: 'COUNTED_CASH', amount: '2.158.000' },
      { part: 'REAL_MONEY', accountId: a.nequiId, amount: '400.000', note: 'Según el extracto' },
    ] satisfies MeetingPart[]) {
      expect(await receive(meeting(id, part, copyAt))).toEqual({ sent: true, entryId: id });
    }

    const { open } = await getReconciliations(db, a.pastorId);
    expect(open).toMatchObject({ title: 'Reunión del domingo', attendeeIds: [a.pastorId, a.treasurerId].sort(), countedCash: { counted: 215_800_000n } });
    expect(open?.differences.find((line) => line.accountId === a.nequiId)).toMatchObject({ real: 40_000_000n, note: 'Según el extracto' });
    for (const action of ['reconciliation.titleChanged', 'reconciliation.attendeesNoted', 'reconciliation.countedCashNoted', 'reconciliation.realMoneyNoted']) {
      expect(await logs(a.churchId, action)).toMatchObject([{ entityId: id, deviceAt }]);
    }
  });

  it('keeps the last one that arrives and says it stepped on a change made after the copy, which stays in the Bitácora', async () => {
    const { id } = await openReconciliation(db, a.treasurerId);
    await noteCountedCash(db, a.treasurerId, { reconciliationId: id, amount: '2.150.000' });

    const answer = await receive(meeting(id, { part: 'COUNTED_CASH', amount: '2.158.000' }));

    expect(answer).toEqual({
      sent: true,
      entryId: id,
      overwritten: { part: 'COUNTED_CASH', changedAt: expect.any(Date), before: '$2.150.000', after: '$2.158.000' },
    });
    expect((await reconciliationRows(a.churchId))[0]).toMatchObject({ countedCash: '2158000.00' });
    expect(await logs(a.churchId, 'reconciliation.changeOverwritten')).toMatchObject([
      { entityId: id, before: { part: 'COUNTED_CASH', value: '$2.150.000' }, after: { part: 'COUNTED_CASH', value: '$2.158.000' }, deviceAt },
    ]);
  });

  it('says nothing when the change on the server is older than the copy, or the same', async () => {
    const { id } = await openReconciliation(db, a.treasurerId);
    await noteCountedCash(db, a.treasurerId, { reconciliationId: id, amount: '2.150.000' });

    expect(await receive(meeting(id, { part: 'COUNTED_CASH', amount: '2.158.000' }, later()))).toEqual({ sent: true, entryId: id });
    await noteCountedCash(db, a.treasurerId, { reconciliationId: id, amount: '2.000.000' });
    expect(await receive(meeting(id, { part: 'COUNTED_CASH', amount: '2.000.000' }))).toEqual({ sent: true, entryId: id });

    expect(await logs(a.churchId, 'reconciliation.changeOverwritten')).toEqual([]);
  });

  it('takes the real money of each account as its own part', async () => {
    const { id } = await openReconciliation(db, a.treasurerId);
    await noteRealMoney(db, a.treasurerId, { reconciliationId: id, accountId: a.cashId, amount: '10.000', note: '' });
    await renameReconciliation(db, a.treasurerId, { reconciliationId: id, title: 'Del computador' });

    expect(await receive(meeting(id, { part: 'REAL_MONEY', accountId: a.nequiId, amount: '20.000', note: '' }))).toEqual({ sent: true, entryId: id });
    expect(await receive(meeting(id, { part: 'TITLE', title: 'Del celular' }))).toMatchObject({
      overwritten: { part: 'TITLE', before: 'Del computador', after: 'Del celular' },
    });
    expect(await receive(meeting(id, { part: 'REAL_MONEY', accountId: a.cashId, amount: '30.000', note: '' }))).toMatchObject({
      overwritten: { part: 'REAL_MONEY', account: 'Efectivo', before: '$10.000', after: '$30.000' },
    });
  });

  it('closes with the attendees noted before, and their names of the day', async () => {
    const { id } = await openReconciliation(db, a.treasurerId);
    await noteAttendees(db, a.treasurerId, { reconciliationId: id, attendeeIds: [a.pastorId] });

    await closeReconciliation(db, a.treasurerId, { reconciliationId: id, attendeeIds: [a.treasurerId, a.pastorId] });

    const [closed] = (await getReconciliations(db, a.pastorId)).closed;
    expect(closed.attendees.map(({ userId }) => userId).sort()).toEqual([a.treasurerId, a.pastorId].sort());
  });

  it('refuses what was noted on one already closed from another device, and the unsent incomes wait for the next one', async () => {
    const { id } = await openReconciliation(db, a.treasurerId);
    await closeReconciliation(db, a.treasurerId, { reconciliationId: id, attendeeIds: [a.treasurerId] });

    expect(await receive(meeting(id, { part: 'COUNTED_CASH', amount: '160.000' }))).toEqual({ sent: false, errors: ['La conciliación ya está cerrada: no se reabre.'] });
    expect(await receive(tithe('160.000'))).toEqual({ sent: true, entryId: expect.any(String) });

    const { rows } = await getLedger(db, a.treasurerId);
    expect(rows).toMatchObject([{ amount: 16_000_000n, reconciled: false }]);
    const next = await openReconciliation(db, a.treasurerId);
    expect((await getReconciliations(db, a.treasurerId)).open).toMatchObject({ id: next.id, pending: [{ amount: 16_000_000n }] });
  });

  it('refuses a part of a reconciliation that is not of the church', async () => {
    const { id } = await openReconciliation(db, b.treasurerId);

    expect(await receive(meeting(id, { part: 'COUNTED_CASH', amount: '160.000' }))).toEqual({ sent: false, errors: ['No hay una conciliación abierta.'] });
    expect(await reconciliationRows(b.churchId)).toMatchObject([{ id, countedCash: null }]);
  });
});
