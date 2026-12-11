import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  deleteEntry,
  editEntry,
  getLedger,
  getMinutes,
  getReconciliations,
  listFunds,
  NotAllowedError,
  openReconciliation,
  recordIncome,
  TreasuryError,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let offerings: { id: string };

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  offerings = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const income = (date: string, concept = `Ofrenda del ${date}`) =>
  recordIncome(db, a.treasurerId, { date, concept, amount: '100.000', fundId: offerings.id, incomeClass: 'OFFERING', accountId: a.cashId });

const form = (concept: string) => ({
  date: '2026-12-04',
  concept,
  amount: '100.000',
  fundId: offerings.id,
  incomeClass: 'OFFERING',
  accountId: a.cashId,
  memberId: '',
  ministryId: '',
  lineItemId: '',
  relatedParty: false,
});

const reconciliationLog = async (churchId: string) =>
  (await auditLog(churchId)).filter((entry) => entry.entity === 'Reconciliation');

describe('openReconciliation', () => {
  it('opens one on the day of the meeting, named after its fortnight, and writes the audit log', async () => {
    const opened = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));

    expect(opened).toMatchObject({ status: 'OPEN', meetingDate: '2026-12-06', fortnight: '2026-11-30' });
    const { open } = await getReconciliations(db, a.treasurerId);
    expect(open).toMatchObject({ id: opened.id, fortnight: '2026-11-30' });
    expect(await reconciliationLog(a.churchId)).toEqual([
      expect.objectContaining({
        userId: a.treasurerId,
        action: 'reconciliation.opened',
        entityId: opened.id,
        after: { fortnight: '2026-11-30', meetingDate: '2026-12-06' },
      }),
    ]);
  });

  it('does not open a second one while another is open, and writes no audit entry for it', async () => {
    await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));

    await expect(openReconciliation(db, a.treasurerId, new Date('2026-12-06T21:00:00Z'))).rejects.toThrow(
      'Ya hay una conciliación abierta',
    );
    expect(await reconciliationLog(a.churchId)).toHaveLength(1);
  });

  it('the database keeps one open per church even if the service is skipped', async () => {
    const insert = (churchId: string) =>
      asApp({ churchId }, (client) =>
        client.query(
          `INSERT INTO reconciliations (id, church_id, fortnight, meeting_date, opened_by) VALUES ($1, $2, '2026-11-30', '2026-12-06', $3)`,
          [randomUUID(), churchId, churchId === a.churchId ? a.treasurerId : b.treasurerId],
        ),
      );
    await insert(a.churchId);
    await expect(insert(a.churchId)).rejects.toThrow();
    // The other church opens its own.
    await expect(insert(b.churchId)).resolves.toBeDefined();
  });

  it('only the treasurer opens one: a pastor reads', async () => {
    await expect(openReconciliation(db, a.pastorId, new Date('2026-12-06T20:00:00Z'))).rejects.toBeInstanceOf(NotAllowedError);
  });
});

describe('closeReconciliation', () => {
  it('takes every pending entry whatever its date, keeps who was present and writes the audit log', async () => {
    const forgotten = await income('2026-10-02');
    const reconciliation = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
    // Recorded during the meeting, with a date after the fortnight: it goes in too (ADR 0002).
    const late = await income('2026-12-04');

    await closeReconciliation(db, a.treasurerId, { reconciliationId: reconciliation.id, attendeeIds: [a.treasurerId, a.pastorId] });

    const { open, closed } = await getReconciliations(db, a.treasurerId);
    expect(open).toBeNull();
    expect(closed).toEqual([
      expect.objectContaining({
        id: reconciliation.id,
        status: 'CLOSED',
        fortnight: '2026-11-30',
        meetingDate: '2026-12-06',
        entryCount: 2,
        attendees: [
          { userId: a.pastorId, name: 'Pastor Iglesia A', role: 'PASTOR' },
          { userId: a.treasurerId, name: 'Tesorero Iglesia A', role: 'TREASURER' },
        ],
      }),
    ]);
    const book = await getLedger(db, a.treasurerId);
    expect(book.rows.map((row) => [row.id, row.reconciled])).toEqual([
      [forgotten.id, true],
      [late.id, true],
    ]);
    // Before it, the lines of the template the closing kept (issue 165).
    expect((await reconciliationLog(a.churchId)).find((one) => one.action === 'reconciliation.closed')).toMatchObject({
      userId: a.treasurerId,
      action: 'reconciliation.closed',
      entityId: reconciliation.id,
      before: { status: 'OPEN' },
      after: { status: 'CLOSED', attendeeIds: [a.treasurerId, a.pastorId], entryIds: [forgotten.id, late.id] },
    });
  });

  it('a rejected close changes nothing and writes no audit entry', async () => {
    await income('2026-12-04');
    const reconciliation = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));

    await expect(closeReconciliation(db, a.treasurerId, { reconciliationId: reconciliation.id, attendeeIds: [] })).rejects.toThrow(
      'Falta marcar quiénes estuvieron presentes',
    );
    // A user of another church is not someone of this one.
    await expect(
      closeReconciliation(db, a.treasurerId, { reconciliationId: reconciliation.id, attendeeIds: [b.pastorId] }),
    ).rejects.toThrow('no es de la iglesia');

    expect((await getReconciliations(db, a.treasurerId)).open).toMatchObject({ id: reconciliation.id });
    expect((await getLedger(db, a.treasurerId)).rows.map((row) => row.reconciled)).toEqual([false]);
    expect(await reconciliationLog(a.churchId)).toHaveLength(1);
  });

  it('a closed one is not reopened nor closed again, and then a new one can be opened', async () => {
    const reconciliation = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
    await closeReconciliation(db, a.treasurerId, { reconciliationId: reconciliation.id, attendeeIds: [a.treasurerId] });

    await expect(
      closeReconciliation(db, a.treasurerId, { reconciliationId: reconciliation.id, attendeeIds: [a.treasurerId] }),
    ).rejects.toBeInstanceOf(TreasuryError);
    await expect(
      asApp({ churchId: a.churchId }, (client) =>
        client.query(`UPDATE reconciliations SET status = 'OPEN', closed_at = NULL WHERE id = $1`, [reconciliation.id]),
      ),
    ).rejects.toThrow();

    const next = await openReconciliation(db, a.treasurerId, new Date('2026-12-20T20:00:00Z'));
    expect(next).toMatchObject({ fortnight: '2026-12-15' });
  });

  it('only the treasurer closes one: a pastor reads', async () => {
    const reconciliation = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
    await expect(
      closeReconciliation(db, a.pastorId, { reconciliationId: reconciliation.id, attendeeIds: [a.pastorId] }),
    ).rejects.toBeInstanceOf(NotAllowedError);
  });

  it('lists the closed ones, the most recent first', async () => {
    for (const day of ['2026-11-22T20:00:00Z', '2026-12-06T20:00:00Z']) {
      const reconciliation = await openReconciliation(db, a.treasurerId, new Date(day));
      await closeReconciliation(db, a.treasurerId, { reconciliationId: reconciliation.id, attendeeIds: [a.treasurerId] });
    }

    const { closed } = await getReconciliations(db, a.pastorId);
    expect(closed.map((reconciliation) => reconciliation.fortnight)).toEqual(['2026-11-30', '2026-11-15']);
  });
});

describe('a reconciled entry', () => {
  it('is not edited nor deleted, by the service or straight in the database', async () => {
    const entry = await income('2026-12-04', 'Ofrenda conciliada');
    const reconciliation = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
    await closeReconciliation(db, a.treasurerId, { reconciliationId: reconciliation.id, attendeeIds: [a.treasurerId] });
    const before = (await auditLog(a.churchId)).length;

    await expect(editEntry(db, a.treasurerId, entry.id, form('Otro concepto'))).rejects.toThrow('ya está conciliado');
    await expect(deleteEntry(db, a.treasurerId, entry.id)).rejects.toThrow('ya está conciliado');
    await expect(
      asApp({ churchId: a.churchId }, (client) => client.query(`UPDATE entries SET concept = 'x' WHERE id = $1`, [entry.id])),
    ).rejects.toThrow();
    await expect(
      asApp({ churchId: a.churchId }, (client) => client.query(`DELETE FROM entries WHERE id = $1`, [entry.id])),
    ).rejects.toThrow();

    expect((await getLedger(db, a.treasurerId)).rows).toEqual([expect.objectContaining({ concept: 'Ofrenda conciliada', reconciled: true })]);
    expect(await auditLog(a.churchId)).toHaveLength(before);
  });

  it('a pending entry is still edited and deleted while a reconciliation is open', async () => {
    const entry = await income('2026-12-04');
    await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));

    await editEntry(db, a.treasurerId, entry.id, form('Corregida en la reunión'));
    await deleteEntry(db, a.treasurerId, entry.id);
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
  });
});

describe('what is closed, straight in the database', () => {
  /** A closed reconciliation and, after it, an open one, as the service leaves them. */
  async function closedAndOpen() {
    const closedOne = await openReconciliation(db, a.treasurerId, new Date('2026-11-22T20:00:00Z'));
    await closeReconciliation(db, a.treasurerId, { reconciliationId: closedOne.id, attendeeIds: [a.treasurerId] });
    const openOne = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
    return { closedId: closedOne.id, openId: openOne.id };
  }
  const sql = (text: string, values: unknown[]) => asApp({ churchId: a.churchId }, (client) => client.query(text, values));

  it('a pending entry is not put into a closed reconciliation, only into the open one', async () => {
    const { closedId, openId } = await closedAndOpen();
    const entry = await income('2026-12-04');

    await expect(sql(`UPDATE entries SET reconciliation_id = $1 WHERE id = $2`, [closedId, entry.id])).rejects.toThrow();
    await expect(sql(`UPDATE entries SET reconciliation_id = $1 WHERE id = $2`, [openId, entry.id])).resolves.toBeDefined();
  });

  it('a new entry is born pending: an INSERT does not bring a reconciliation', async () => {
    const { closedId, openId } = await closedAndOpen();
    const insert = (reconciliationId: string) =>
      sql(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, income_class, account_id, recorded_by, reconciliation_id)
         VALUES ($1, $2, 'INCOME', '2026-12-04', 'Ofrenda', 1000, $3, 'OFFERING', (SELECT id FROM money_accounts WHERE kind = 'CASH'), $4, $5)`,
        [randomUUID(), a.churchId, offerings.id, a.treasurerId, reconciliationId],
      );

    await expect(insert(closedId)).rejects.toThrow();
    await expect(insert(openId)).rejects.toThrow();
  });

  it('an attendee only enters or moves into an open reconciliation', async () => {
    const { closedId, openId } = await closedAndOpen();
    await sql(`INSERT INTO reconciliation_attendees (church_id, reconciliation_id, user_id, name) VALUES ($1, $2, $3, 'Pastor')`, [
      a.churchId,
      openId,
      a.pastorId,
    ]);

    await expect(
      sql(`INSERT INTO reconciliation_attendees (church_id, reconciliation_id, user_id, name) VALUES ($1, $2, $3, 'Pastor')`, [
        a.churchId,
        closedId,
        a.pastorId,
      ]),
    ).rejects.toThrow();
    await expect(
      sql(`UPDATE reconciliation_attendees SET reconciliation_id = $1 WHERE reconciliation_id = $2 AND user_id = $3`, [
        closedId,
        openId,
        a.pastorId,
      ]),
    ).rejects.toThrow();
  });
});

describe('two churches', () => {
  it('a church does not see nor close the reconciliations of another', async () => {
    await income('2026-12-04');
    const ofA = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
    await closeReconciliation(db, a.treasurerId, { reconciliationId: ofA.id, attendeeIds: [a.treasurerId] });
    const ofB = await openReconciliation(db, b.treasurerId, new Date('2026-12-06T20:00:00Z'));

    expect(await getReconciliations(db, b.treasurerId)).toMatchObject({ open: { id: ofB.id }, closed: [] });
    expect(await getReconciliations(db, a.pastorId)).toMatchObject({ open: null, closed: [{ id: ofA.id }] });
    await expect(
      closeReconciliation(db, a.treasurerId, { reconciliationId: ofB.id, attendeeIds: [a.treasurerId] }),
    ).rejects.toThrow('No hay una conciliación abierta.');

    const seen = await asApp({ churchId: b.churchId }, async (client) => ({
      reconciliations: (await client.query('SELECT id FROM reconciliations')).rows,
      attendees: (await client.query('SELECT user_id FROM reconciliation_attendees')).rows,
    }));
    expect(seen).toEqual({ reconciliations: [{ id: ofB.id }], attendees: [] });
    expect(await reconciliationLog(b.churchId)).toEqual([expect.objectContaining({ action: 'reconciliation.opened', entityId: ofB.id })]);
  });

  it('the people who can be marked present are those of the church', async () => {
    const { people } = await getReconciliations(db, a.treasurerId);
    expect(people).toEqual([
      { userId: a.pastorId, name: 'Pastor Iglesia A', role: 'PASTOR' },
      { userId: a.treasurerId, name: 'Tesorero Iglesia A', role: 'TREASURER' },
    ]);
  });
});

describe('the date a new income proposes (spec 113, stories 21 to 26)', () => {
  const proposedOn = async (day: string) => (await getReconciliations(db, a.treasurerId, new Date(`${day}T20:00:00Z`))).incomeDate;
  const meet = () => openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
  const close = (church: Church, reconciliationId: string) =>
    closeReconciliation(db, church.treasurerId, { reconciliationId, attendeeIds: [church.treasurerId] });

  it('follows the open reconciliation and, closed, the fortnight the next meeting will close', async () => {
    expect(await proposedOn('2026-12-06')).toBe('2026-11-30');

    const { id } = await meet();
    expect(await proposedOn('2026-12-20')).toBe('2026-11-30');

    await close(a, id);
    expect(await proposedOn('2026-12-07')).toBe('2026-12-15');
    expect(await proposedOn('2026-12-16')).toBe('2026-12-15');
  });

  it('does not look at the reconciliations of another church', async () => {
    const other = await openReconciliation(db, b.treasurerId, new Date('2026-12-06T20:00:00Z'));
    expect(await proposedOn('2026-12-07')).toBe('2026-11-30');

    await close(b, other.id);
    expect(await proposedOn('2026-12-07')).toBe('2026-11-30');
  });

  it('is not marked in the minutes as dated in an earlier fortnight', async () => {
    await close(a, (await meet()).id);
    await income(await proposedOn('2026-12-07'));

    const next = await openReconciliation(db, a.treasurerId, new Date('2026-12-18T20:00:00Z'));
    await close(a, next.id);

    const minutes = await getMinutes(db, a.treasurerId, next.id);
    expect(minutes!.movements.map((row) => [row.date, row.earlier])).toEqual([['2026-12-15', false]]);
  });
});
