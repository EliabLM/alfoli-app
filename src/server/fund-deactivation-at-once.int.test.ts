import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { meanwhile } from '@/test/concurrent';
import { createDb, type Db } from './db';
import {
  closeReconciliation,
  createFund,
  getFundLedger,
  listFunds,
  listLineItems,
  openReconciliation,
  recordOutflow,
  saveDistribution,
  setFundActive,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const MONDAY = new Date('2026-12-06T20:00:00Z');

let a: Church;
let fundId: string;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  fundId = (await createFund(db, a.treasurerId, { name: 'Misiones' })).id;
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const deactivate = (on: Db = db) => setFundActive(on, a.treasurerId, fundId, false);

const fund = async () => (await listFunds(db, a.treasurerId)).find((one) => one.id === fundId)!;
const balance = async () => (await getFundLedger(db, a.treasurerId, fundId))!.balance;

async function meetingWithATransferToTheFund() {
  const reconciliationId = (await openReconciliation(db, a.treasurerId, MONDAY)).id;
  const lineItem = (await listLineItems(db, a.treasurerId)).find((item) => item.toFundId === fundId)!;
  await saveDistribution(db, a.treasurerId, {
    reconciliationId,
    lines: [
      { id: randomUUID(), lineItemId: lineItem.id, concept: '', ministryId: null, parts: [{ accountId: a.cashId, amount: '40.000' }] },
    ],
  });
  return (on: Db) => closeReconciliation(on, a.treasurerId, { reconciliationId, attendeeIds: [a.treasurerId] });
}

describe('closing with a transfer to a fund that is being deactivated', () => {
  it('closes and refuses the deactivation when the closing got there first', async () => {
    const close = await meetingWithATransferToTheFund();

    const result = await meanwhile(db, 'entry.create', close, deactivate);

    expect(result.first).toMatchObject({ ok: true });
    expect(result.second).toMatchObject({ ok: false, errors: [expect.stringContaining('No se puede desactivar')] });
    expect(result.secondWaited).toBe(true);
    expect(await fund()).toMatchObject({ active: true });
    expect(await balance()).toBe(4_000_000n);
  });

  it('refuses the closing when the deactivation got there first', async () => {
    const close = await meetingWithATransferToTheFund();

    const result = await meanwhile(db, 'auditLog.create', deactivate, () => close(db));

    expect(result.first).toMatchObject({ ok: true });
    expect(result.second).toMatchObject({ ok: false, errors: [expect.stringContaining('que está desactivado')] });
    expect(await fund()).toMatchObject({ active: false });
    expect(await balance()).toBe(0n);
  });
});

describe('an outflow of a fund that is being deactivated', () => {
  const outflow = (on: Db) => recordOutflow(on, a.treasurerId, fundId, { date: '2026-12-04', concept: 'Pasajes', amount: '40.000' });

  it('is saved and the deactivation refused when the outflow got there first', async () => {
    const result = await meanwhile(db, 'fundEntry.create', outflow, deactivate);

    expect(result.first).toMatchObject({ ok: true });
    expect(result.second).toMatchObject({ ok: false, errors: [expect.stringContaining('No se puede desactivar')] });
    expect(await fund()).toMatchObject({ active: true });
  });

  it('is refused when the deactivation got there first', async () => {
    const result = await meanwhile(db, 'auditLog.create', deactivate, () => outflow(db));

    expect(result.second).toMatchObject({ ok: false, errors: [expect.stringContaining('está desactivado')] });
    expect(await balance()).toBe(0n);
  });
});
