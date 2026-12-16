import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  deleteReconciliation,
  getReconciliations,
  listFunds,
  getAuditEntry,
  listAuditLog,
  listLineItems,
  listMinistries,
  noteCountedCash,
  noteRealMoney,
  openOpeningBalances,
  openReconciliation,
  recordAccountTransfer,
  recordExpense,
  recordIncome,
  reverseEntry,
  saveDistribution,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const AT = new Date('2026-12-16T20:00:00Z');

const sql = <T = Record<string, unknown>>(church: Church, text: string, values: unknown[] = []) =>
  asApp({ churchId: church.churchId }, async (client) => (await client.query(text, values)).rows as T[]);

const entriesOf = (church: Church) => sql(church, 'SELECT * FROM entries ORDER BY id');

async function book(church: Church) {
  const general = (await listFunds(db, church.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  const income = (incomeClass: 'TITHE' | 'OFFERING', accountId: string, amount: string) =>
    recordIncome(db, church.treasurerId, {
      date: '2026-12-13',
      concept: '',
      amount,
      fundId: general,
      incomeClass,
      accountId,
      anonymous: incomeClass === 'TITHE',
    });
  const loose = await income('OFFERING', church.cashId, '80.000');
  const counted = await income('TITHE', church.nequiId, '120.000');
  await income('OFFERING', church.nequiId, '30.000');
  await recordExpense(db, church.treasurerId, {
    date: '2026-12-14',
    concept: 'Bombillos inventados',
    amount: '15.000',
    fundId: general,
    accountId: church.cashId,
    ministryId: (await listMinistries(db, church.treasurerId)).find((ministry) => ministry.kind === 'ADMINISTRATION')!.id,
    lineItemId: '',
    relatedParty: false,
  });
  await recordAccountTransfer(db, church.treasurerId, {
    date: '2026-12-14',
    concept: 'Consignación inventada',
    amount: '10.000',
    fundId: general,
    fromAccountId: church.cashId,
    toAccountId: church.nequiId,
  });
  return { looseId: loose.id, countedId: counted.id };
}

async function mark(church: Church, reconciliationId: string, { looseId, countedId }: { looseId: string; countedId: string }) {
  await sql(church, 'UPDATE entries SET loose_cash_of_id = $2 WHERE id = $1', [looseId, reconciliationId]);
  await sql(church, 'UPDATE entries SET counted_transfer_of_id = $2 WHERE id = $1', [countedId, reconciliationId]);
}

async function workedOn(church: Church) {
  const marked = await book(church);
  const { id } = await openReconciliation(db, church.treasurerId, AT);
  await mark(church, id, marked);
  await noteCountedCash(db, church.treasurerId, { reconciliationId: id, amount: '65.000' });
  await noteRealMoney(db, church.treasurerId, { reconciliationId: id, accountId: church.cashId, amount: '55.000', note: 'Nota inventada' });
  await saveDistribution(db, church.treasurerId, { reconciliationId: id, lines: [await line(church)] });
  await sql(church, 'INSERT INTO reconciliation_attendees (church_id, reconciliation_id, user_id, name) VALUES ($1, $2, $3, $4)', [
    church.churchId,
    id,
    church.pastorId,
    'Persona inventada',
  ]);
  return { id, ...marked };
}

async function line(church: Church) {
  const payroll = (await listLineItems(db, church.treasurerId)).find((item) => item.kind === 'PAYROLL')!;
  return {
    id: randomUUID(),
    lineItemId: payroll.id,
    concept: 'Persona inventada',
    ministryId: payroll.ministryId,
    parts: [{ accountId: church.cashId, amount: '20.000' }],
  };
}

const remove = (church: Church, reconciliationId: string) => deleteReconciliation(db, church.treasurerId, { reconciliationId });

const close = (church: Church, reconciliationId: string) =>
  closeReconciliation(db, church.treasurerId, { reconciliationId, attendeeIds: [church.treasurerId] });

async function rowsLeft(church: Church) {
  const [row] = await sql(
    church,
    `SELECT (SELECT count(*)::int FROM reconciliations) AS reconciliations,
            (SELECT count(*)::int FROM reconciliation_real_money) AS "realMoney",
            (SELECT count(*)::int FROM reconciliation_attendees) AS attendees,
            (SELECT count(*)::int FROM distribution_lines) AS lines,
            (SELECT count(*)::int FROM distribution_parts) AS parts`,
  );
  return row;
}

const NOTHING = { reconciliations: 0, realMoney: 0, attendees: 0, lines: 0, parts: 0 };
const EVERYTHING = { reconciliations: 1, realMoney: 1, attendees: 1, lines: 1, parts: 1 };

describe('deleting an open reconciliation (issue 333)', () => {
  it('leaves every column of every entry as it was, but for the marks towards it', async () => {
    const { id } = await workedOn(a);
    const before = await entriesOf(a);
    expect(before).toHaveLength(5);
    expect(before.filter((entry) => entry.loose_cash_of_id === id)).toHaveLength(1);
    expect(before.filter((entry) => entry.counted_transfer_of_id === id)).toHaveLength(1);

    await remove(a, id);

    expect(await entriesOf(a)).toEqual(before.map((entry) => ({ ...entry, loose_cash_of_id: null, counted_transfer_of_id: null })));
  });

  it('takes the reconciliation with its real money, its distribution and its attendees', async () => {
    const { id } = await workedOn(a);
    expect(await rowsLeft(a)).toEqual(EVERYTHING);

    await remove(a, id);

    expect(await rowsLeft(a)).toEqual(NOTHING);
  });

  it('notes in the Bitácora who deleted it, when, and its title and fortnight', async () => {
    const { id } = await workedOn(a);
    const before = await auditLog(a.churchId);

    await remove(a, id);

    expect((await auditLog(a.churchId)).slice(before.length)).toEqual([
      {
        userId: a.treasurerId,
        action: 'reconciliation.deleted',
        entity: 'Reconciliation',
        entityId: id,
        before: { title: 'Quincena del 15-dic-2026', fortnight: '2026-12-15', meetingDate: '2026-12-16' },
        after: null,
      },
    ]);
  });

  it('lets another one be opened right away, with nothing of the deleted one', async () => {
    const { id } = await workedOn(a);

    await remove(a, id);
    const again = await openReconciliation(db, a.treasurerId, AT);

    expect(again.id).not.toBe(id);
    const { open } = await getReconciliations(db, a.treasurerId, AT);
    expect(open).toMatchObject({ id: again.id, distribution: { saved: false } });
    expect(open!.pending).toHaveLength(5);
    expect(open!.countedCash.counted).toBeNull();
    expect(open!.differences.every((difference) => difference.real === null)).toBe(true);
  });

  it('takes the reversals that were pending as they are', async () => {
    const { looseId } = await book(a);
    await close(a, (await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'))).id);
    await reverseEntry(db, a.treasurerId, looseId, { reason: 'Se registró dos veces' });
    const before = await entriesOf(a);
    const { id } = await openReconciliation(db, a.treasurerId, AT);

    await remove(a, id);

    expect(await entriesOf(a)).toEqual(before);
  });
});

describe('what is not deleted (issue 333)', () => {
  it('a closed reconciliation', async () => {
    const { id } = await workedOn(a);
    await sql(a, 'DELETE FROM reconciliation_attendees');
    await close(a, id);
    const [entries, rows, log] = [await entriesOf(a), await rowsLeft(a), await auditLog(a.churchId)];

    await expect(remove(a, id)).rejects.toThrow('La conciliación ya está cerrada: no se borra.');

    expect(await entriesOf(a)).toEqual(entries);
    expect(await rowsLeft(a)).toEqual(rows);
    expect(await auditLog(a.churchId)).toEqual(log);
  });

  it('the one of the opening balances', async () => {
    const { id } = await openOpeningBalances(db, a.treasurerId, AT);
    const log = await auditLog(a.churchId);

    await expect(remove(a, id)).rejects.toThrow('La conciliación de los saldos iniciales no se borra.');

    expect((await rowsLeft(a)).reconciliations).toBe(1);
    expect(await auditLog(a.churchId)).toEqual(log);
  });

  it.each([randomUUID(), 'no-es-un-id'])('one that never existed (%s)', async (id) => {
    await expect(remove(a, id)).rejects.toThrow('La conciliación no existe.');

    expect(await auditLog(a.churchId)).toEqual([]);
  });

  it('the one of another church', async () => {
    const { id } = await workedOn(a);
    const [entries, log] = [await entriesOf(a), await auditLog(a.churchId)];

    await expect(remove(b, id)).rejects.toThrow('La conciliación no existe.');

    expect(await rowsLeft(a)).toEqual(EVERYTHING);
    expect(await entriesOf(a)).toEqual(entries);
    expect(await auditLog(a.churchId)).toEqual(log);
    expect(await auditLog(b.churchId)).toEqual([]);
  });

  it('does not touch the open one of another church', async () => {
    const { id } = await workedOn(a);
    await workedOn(b);
    const entries = await entriesOf(b);

    await remove(a, id);

    expect(await rowsLeft(b)).toEqual(EVERYTHING);
    expect(await entriesOf(b)).toEqual(entries);
  });
});

describe('deleting is one transaction (issue 333)', () => {
  it('leaves everything in place when the Bitácora cannot be written', async () => {
    const { id } = await workedOn(a);
    const entries = await entriesOf(a);
    await ownerPool.query(`
      CREATE FUNCTION refuse_deletion_log() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'no log today'; END $$;
      CREATE TRIGGER refuse_deletion_log BEFORE INSERT ON audit_logs
        FOR EACH ROW WHEN (NEW.action = 'reconciliation.deleted') EXECUTE FUNCTION refuse_deletion_log();
    `);
    try {
      await expect(remove(a, id)).rejects.toThrow();
    } finally {
      await ownerPool.query('DROP TRIGGER refuse_deletion_log ON audit_logs; DROP FUNCTION refuse_deletion_log();');
    }

    expect(await rowsLeft(a)).toEqual(EVERYTHING);
    expect(await entriesOf(a)).toEqual(entries);
  });
});

describe('deleting at the same time as something else (issue 333)', () => {
  async function waiting(count: number) {
    for (let tries = 0; tries < 200; tries++) {
      const { rows } = await appPool.query(
        `SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      );
      if (rows[0].n >= count) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error(`there were never ${count} transactions waiting for a lock`);
  }

  async function inOrder(id: string, first: () => Promise<unknown>, second: () => Promise<unknown>) {
    const client = await appPool.connect();
    const settled = (work: Promise<unknown>) =>
      work.then(
        () => null,
        (error: Error) => error.message,
      );
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.church_id', $1, true)`, [a.churchId]);
      await client.query('SELECT 1 FROM reconciliations WHERE id = $1 FOR UPDATE', [id]);
      const one = settled(first());
      await waiting(1);
      const two = settled(second());
      await waiting(2);
      await client.query('COMMIT');
      return await Promise.all([one, two]);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  it('when the close gets there first, it closes and the deletion is refused', async () => {
    const { id } = await workedOn(a);
    await sql(a, 'DELETE FROM reconciliation_attendees');

    expect(await inOrder(id, () => close(a, id), () => remove(a, id))).toEqual([null, 'La conciliación ya está cerrada: no se borra.']);

    expect(await sql(a, 'SELECT status::text FROM reconciliations')).toEqual([{ status: 'CLOSED' }]);
    expect((await auditLog(a.churchId)).filter((row) => row.action === 'reconciliation.deleted')).toEqual([]);
  });

  it('when the deletion gets there first, the close is refused and no entry is taken', async () => {
    const { id } = await workedOn(a);
    await sql(a, 'DELETE FROM reconciliation_attendees');
    const entries = await entriesOf(a);

    expect(await inOrder(id, () => remove(a, id), () => close(a, id))).toEqual([null, 'No hay una conciliación abierta.']);

    expect(await rowsLeft(a)).toEqual(NOTHING);
    expect(await entriesOf(a)).toEqual(entries.map((entry) => ({ ...entry, loose_cash_of_id: null, counted_transfer_of_id: null })));
  });

  it('a distribution being saved is deleted with its reconciliation', async () => {
    const { id } = await workedOn(a);
    const other = await line(a);

    expect(await inOrder(id, () => saveDistribution(db, a.treasurerId, { reconciliationId: id, lines: [other] }), () => remove(a, id))).toEqual([null, null]);

    expect(await rowsLeft(a)).toEqual(NOTHING);
  });

  it('a distribution that arrives after the deletion is refused and leaves nothing', async () => {
    const { id } = await workedOn(a);
    const other = await line(a);

    expect(await inOrder(id, () => remove(a, id), () => saveDistribution(db, a.treasurerId, { reconciliationId: id, lines: [other] }))).toEqual([null, 'No hay una conciliación abierta.']);

    expect(await rowsLeft(a)).toEqual(NOTHING);
  });

  it('two deletions of the same one end well, and only one is noted', async () => {
    const { id } = await workedOn(a);

    expect(await inOrder(id, () => remove(a, id), () => remove(a, id))).toEqual([null, null]);

    expect((await auditLog(a.churchId)).filter((row) => row.action === 'reconciliation.deleted')).toHaveLength(1);
  });

  it('deleting it again later ends well too, and notes nothing', async () => {
    const { id } = await workedOn(a);
    await remove(a, id);
    const log = await auditLog(a.churchId);

    await remove(a, id);

    expect(await auditLog(a.churchId)).toEqual(log);
  });
});

describe('the Bitácora of a deleted reconciliation (issue 333)', () => {
  const told = async (church: Church) =>
    (await listAuditLog(db, church.pastorId, { size: 100 })).rows.filter((row) => row.entity === 'Reconciliation');

  it('keeps calling it by its title, in the deletion and in everything noted before', async () => {
    const { id } = await workedOn(a);
    const before = await told(a);
    expect(before.length).toBeGreaterThan(3);

    await remove(a, id);

    const after = await told(a);
    expect(after).toHaveLength(before.length + 1);
    expect([...new Set(after.map((row) => row.what))]).toEqual(['Quincena del 15-dic-2026']);
  });

  it('tells what was deleted with its title, its fortnight and its meeting', async () => {
    const { id } = await workedOn(a);

    await remove(a, id);

    const [row] = await told(a);
    expect(await getAuditEntry(db, a.pastorId, row.id)).toMatchObject({
      what: 'Quincena del 15-dic-2026',
      label: { sentence: 'borró una conciliación', title: 'Conciliación borrada', tone: 'void', icon: 'void' },
      changes: [
        { field: 'Título', before: 'Quincena del 15-dic-2026', after: null },
        { field: 'Quincena', before: '15-dic-2026', after: null },
        { field: 'Reunión', before: '16-dic-2026', after: null },
      ],
    });
  });

  it('does not take the title from the log of another church', async () => {
    const { id } = await workedOn(a);
    await remove(a, id);
    await sql(b, `INSERT INTO audit_logs (id, church_id, user_id, action, entity, entity_id) VALUES ($1, $2, $3, 'reconciliation.opened', 'Reconciliation', $4)`, [
      randomUUID(),
      b.churchId,
      b.treasurerId,
      id,
    ]);

    expect((await told(b)).map((row) => row.what)).toEqual(['Ya no existe']);
  });
});
