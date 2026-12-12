import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  createFund,
  createMember,
  deleteEntry,
  deleteOutflow,
  listFunds,
  listMinistries,
  openReconciliation,
  recordAccountTransfer,
  recordCountTransfer,
  recordEnvelope,
  recordExpense,
  recordIncome,
  recordLooseCash,
  recordOutflow,
  setFundActive,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const MONDAY = new Date('2026-12-06T20:00:00Z');
const CHANGED = 'El envío anterior sí quedó guardado, así que este no se registró. Revíselo antes de guardar de nuevo.';
const DELETED = 'El envío anterior sí quedó guardado y después se borró, así que este no se registró. Guarde de nuevo si hace falta.';

let a: Church;
let b: Church;

type Setup = { church: Church; general: string; meeting: string; member: string; ministry: string };

async function setup(church: Church): Promise<Setup> {
  const general = (await listFunds(db, church.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  const member = (await createMember(db, church.treasurerId, { name: 'Familia Ríos Prueba', type: 'FAMILY' })).id;
  const meeting = (await openReconciliation(db, church.treasurerId, MONDAY)).id;
  const ministry = (await listMinistries(db, church.treasurerId))[0].id;
  return { church, general, meeting, member, ministry };
}

let own: Setup;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  own = await setup(a);
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const income = ({ church, general }: Setup, submissionId?: string, amount = '20.000') =>
  recordIncome(db, church.treasurerId, {
    submissionId,
    date: '2026-12-04',
    concept: 'Ofrenda del culto',
    amount,
    fundId: general,
    incomeClass: 'OFFERING',
    accountId: church.cashId,
  });

const expense = ({ church, general, ministry }: Setup, submissionId?: string, amount = '2.000') =>
  recordExpense(db, church.treasurerId, {
    submissionId,
    date: '2026-12-04',
    concept: 'Gasto inventado',
    amount,
    fundId: general,
    accountId: church.cashId,
    ministryId: ministry,
    lineItemId: '',
    relatedParty: false,
  });

const accountTransfer = ({ church, general }: Setup, submissionId?: string, amount = '1.000') =>
  recordAccountTransfer(db, church.treasurerId, {
    submissionId,
    date: '2026-12-04',
    concept: 'Traslado inventado',
    amount,
    fundId: general,
    fromAccountId: church.cashId,
    toAccountId: church.nequiId,
  });

const envelope = ({ church, meeting, member }: Setup, submissionId?: string, amount = '5.000') =>
  recordEnvelope(db, church.treasurerId, { submissionId, reconciliationId: meeting, memberId: member, amount });

const looseCash = ({ church, meeting }: Setup, submissionId?: string, amount = '3.000') =>
  recordLooseCash(db, church.treasurerId, { submissionId, reconciliationId: meeting, amount, concept: '' });

const countTransfer = ({ church, meeting }: Setup, submissionId?: string, amount = '7.000') =>
  recordCountTransfer(db, church.treasurerId, {
    submissionId,
    reconciliationId: meeting,
    kind: 'OFFERING',
    memberId: '',
    concept: '',
    amount,
    accountId: church.nequiId,
  });

const FORMS = [
  ['income', income],
  ['expense', expense],
  ['account transfer', accountTransfer],
  ['envelope', envelope],
  ['loose cash', looseCash],
  ['count transfer', countTransfer],
] as const;

const count = async (table: 'entries' | 'submissions', church = a) =>
  asApp({ churchId: church.churchId }, async (client) => (await client.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n);

const created = async () => (await auditLog(a.churchId)).filter((entry) => entry.action === 'entry.created');

describe.each(FORMS)('repeating the send of an %s', (_, send) => {
  it('gives back what was saved without recording it again', async () => {
    const submissionId = randomUUID();
    const first = await send(own, submissionId);

    const again = await send(own, submissionId);

    expect(again).toEqual(first);
    expect(await count('entries')).toBe(1);
    expect(await created()).toHaveLength(1);
  });

  it('records nothing with other data and says the earlier one was saved', async () => {
    const submissionId = randomUUID();
    const first = await send(own, submissionId);

    await expect(send(own, submissionId, '9.000')).rejects.toMatchObject({ name: 'EarlierSubmissionError', errors: [CHANGED], entryId: first.id });

    expect(await count('entries')).toBe(1);
  });

  it('leaves one entry when both requests arrive at once', async () => {
    const submissionId = randomUUID();

    const results = await Promise.all([1, 2, 3, 4].map(() => send(own, submissionId)));

    expect(new Set(results.map((entry) => entry.id)).size).toBe(1);
    expect(await count('entries')).toBe(1);
    expect(await created()).toHaveLength(1);
  });

  it('records two when they are two sends', async () => {
    await send(own, randomUUID());
    await send(own, randomUUID());
    await send(own);
    await send(own);

    expect(await count('entries')).toBe(4);
  });
});

describe('the submission id', () => {
  it('does not record again what was saved and then deleted', async () => {
    const submissionId = randomUUID();
    const saved = await income(own, submissionId);
    await deleteEntry(db, a.treasurerId, saved.id);

    await expect(income(own, submissionId)).rejects.toMatchObject({ errors: [DELETED] });

    expect(await count('entries')).toBe(0);
  });

  it('gives back the saved entry even if the meeting closed meanwhile', async () => {
    const submissionId = randomUUID();
    const first = await envelope(own, submissionId);
    await closeReconciliation(db, a.treasurerId, { reconciliationId: own.meeting, attendeeIds: [a.treasurerId] });

    expect((await envelope(own, submissionId)).id).toBe(first.id);
    expect(await count('entries')).toBe(1);
  });

  it('is not spent by a refused send', async () => {
    const submissionId = randomUUID();
    await expect(income(own, submissionId, '')).rejects.toThrow();

    await income(own, submissionId);

    expect(await count('entries')).toBe(1);
  });

  it('is saved together with the entry and the audit log, or not at all', async () => {
    const submissionId = randomUUID();
    await ownerPool.query(`CREATE FUNCTION fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'no audit'; END $$`);
    await ownerPool.query(`CREATE TRIGGER fail_audit BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION fail_audit()`);
    try {
      await expect(income(own, submissionId)).rejects.toThrow();
    } finally {
      await ownerPool.query(`DROP TRIGGER fail_audit ON audit_logs`);
      await ownerPool.query(`DROP FUNCTION fail_audit`);
    }

    expect([await count('entries'), await count('submissions')]).toEqual([0, 0]);
  });

  it('of one church does nothing and shows nothing in another', async () => {
    const other = await setup(b);
    const submissionId = randomUUID();
    const first = await income(own, submissionId);

    const theirs = await income(other, submissionId, '9.000');

    expect(theirs.id).not.toBe(first.id);
    expect(await count('entries', b)).toBe(1);
    expect(await count('submissions', b)).toBe(1);
    expect(await count('submissions', a)).toBe(1);
  });

  it('must be an id', async () => {
    await expect(income(own, 'otra cosa')).rejects.toMatchObject({ name: 'TreasuryError' });

    expect(await count('entries')).toBe(0);
  });

  it('cannot be changed or removed by the app', async () => {
    await income(own, randomUUID());

    for (const sql of ['UPDATE submissions SET content = \'otro\'', 'DELETE FROM submissions']) {
      await expect(asApp({ churchId: a.churchId }, (client) => client.query(sql))).rejects.toThrow(/permission denied/);
    }
  });
});

describe('repeating the send of an outflow of a fund (issue 305)', () => {
  const setAside = async ({ church }: Setup) =>
    (await createFund(db, church.treasurerId, { name: 'Protemplo inventado', openingBalance: '900.000' })).id;

  const outflow = ({ church }: Setup, fundId: string, submissionId?: string, amount = '5.000') =>
    recordOutflow(db, church.treasurerId, fundId, { submissionId, date: '2026-12-04', concept: 'Salida inventada', amount });

  const outflows = async (church = a) =>
    asApp({ churchId: church.churchId }, async (client) =>
      (await client.query(`SELECT count(*)::int AS n FROM fund_entries WHERE type = 'OUTFLOW'`)).rows[0].n,
    );

  const logged = async () => (await auditLog(a.churchId)).filter((entry) => entry.action === 'outflow.created');

  let fund: string;

  beforeEach(async () => {
    fund = await setAside(own);
  });

  it('gives back what was saved without recording it again', async () => {
    const submissionId = randomUUID();
    const first = await outflow(own, fund, submissionId);

    const again = await outflow(own, fund, submissionId);

    expect(again).toEqual(first);
    expect(await outflows()).toBe(1);
    expect(await logged()).toHaveLength(1);
  });

  it('gives back the saved outflow even if the fund was deactivated meanwhile', async () => {
    const submissionId = randomUUID();
    const first = await outflow(own, fund, submissionId, '900.000');
    await setFundActive(db, a.treasurerId, fund, false);

    expect((await outflow(own, fund, submissionId, '900.000')).id).toBe(first.id);
    expect(await outflows()).toBe(1);
  });

  it('records nothing with other data and says the earlier one was saved', async () => {
    const submissionId = randomUUID();
    const first = await outflow(own, fund, submissionId);
    const other = (await createFund(db, a.treasurerId, { name: 'Misiones inventadas' })).id;
    const rejected = { name: 'EarlierSubmissionError', errors: [CHANGED], entryId: first.id };

    await expect(outflow(own, fund, submissionId, '9.000')).rejects.toMatchObject(rejected);
    await expect(outflow(own, other, submissionId)).rejects.toMatchObject(rejected);

    expect(await outflows()).toBe(1);
  });

  it('does not record again what was saved and then deleted', async () => {
    const submissionId = randomUUID();
    const saved = await outflow(own, fund, submissionId);
    await deleteOutflow(db, a.treasurerId, saved.id);

    await expect(outflow(own, fund, submissionId)).rejects.toMatchObject({ errors: [DELETED] });

    expect(await outflows()).toBe(0);
  });

  it('leaves one outflow when the requests arrive at once', async () => {
    const submissionId = randomUUID();

    const results = await Promise.all([1, 2, 3, 4].map(() => outflow(own, fund, submissionId)));

    expect(new Set(results.map((saved) => saved.id)).size).toBe(1);
    expect(await outflows()).toBe(1);
    expect(await logged()).toHaveLength(1);
  });

  it('records two when they are two sends', async () => {
    await outflow(own, fund, randomUUID());
    await outflow(own, fund, randomUUID());

    expect(await outflows()).toBe(2);
  });

  it('is not spent by a refused send', async () => {
    const submissionId = randomUUID();
    await expect(outflow(own, fund, submissionId, '')).rejects.toThrow();

    await outflow(own, fund, submissionId);

    expect(await outflows()).toBe(1);
  });

  it('of one church does nothing and shows nothing in another', async () => {
    const other = await setup(b);
    const submissionId = randomUUID();
    const first = await outflow(own, fund, submissionId);

    const theirs = await outflow(other, await setAside(other), submissionId, '9.000');

    expect(theirs.id).not.toBe(first.id);
    expect(await outflows(b)).toBe(1);
    expect(await outflows(a)).toBe(1);
  });
});
