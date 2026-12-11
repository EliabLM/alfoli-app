import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  createFund,
  createMember,
  createMinistry,
  deleteFund,
  deleteOutflow,
  editOutflow,
  getFundLedger,
  getLedger,
  getMinutes,
  listAuditLog,
  listFunds,
  NotAllowedError,
  openReconciliation,
  recordExpense,
  recordIncome,
  recordOutflow,
  reverseEntry,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let general: { id: string };
let titheOfTithes: { id: string };
let building: { id: string };

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  const funds = await listFunds(db, a.treasurerId);
  general = funds.find((fund) => fund.kind === 'GENERAL')!;
  titheOfTithes = funds.find((fund) => fund.kind === 'TITHE_OF_TITHES')!;
  building = await createFund(db, a.treasurerId, { name: 'Protemplo' });
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const outflow = (extra: Partial<{ date: string; concept: string; amount: string }> = {}) => ({
  date: '2026-12-07',
  concept: 'Líder de alabanza: Ana Gómez',
  amount: '150.000',
  ...extra,
});

const outflowLog = async (churchId = a.churchId) => (await auditLog(churchId)).filter((entry) => entry.entity === 'Outflow');

/** A meeting of 6-dic with one tithe of $1.000.000: closing it moves $100.000 to the Diezmo de diezmos. */
async function closeMeeting(church = a) {
  const member = await createMember(db, church.treasurerId, { name: 'Rincón Ortega', type: 'FAMILY' });
  const fundId = (await listFunds(db, church.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  await recordIncome(db, church.treasurerId, {
    date: '2026-12-04',
    concept: '',
    amount: '1.000.000',
    fundId,
    incomeClass: 'TITHE',
    accountId: church.cashId,
    memberId: member.id,
  });
  const meeting = await openReconciliation(db, church.treasurerId, new Date('2026-12-06T20:00:00Z'));
  await closeReconciliation(db, church.treasurerId, { reconciliationId: meeting.id, attendeeIds: [church.treasurerId] });
  return meeting.id;
}

describe('recordOutflow', () => {
  it('takes money out of the fund, in its ledger, and the log keeps what was recorded', async () => {
    await closeMeeting();

    const saved = await recordOutflow(db, a.treasurerId, titheOfTithes.id, outflow({ amount: '60.000' }));
    const book = await getFundLedger(db, a.treasurerId, titheOfTithes.id);

    expect(saved).toMatchObject({ fundId: titheOfTithes.id, date: '2026-12-07', concept: 'Líder de alabanza: Ana Gómez', amount: 6_000_000n, warnings: [] });
    expect(book).toMatchObject({ fund: { id: titheOfTithes.id, name: 'Diezmo de diezmos' }, balance: 4_000_000n, negative: false });
    expect(book!.rows.map(({ concept, in: came, out, balance }) => ({ concept, in: came, out, balance }))).toEqual([
      { concept: 'Líder de alabanza: Ana Gómez', in: null, out: 6_000_000n, balance: 4_000_000n },
      { concept: 'Traslado al Diezmo de diezmos · quincena del 30 de noviembre', in: 10_000_000n, out: null, balance: 10_000_000n },
    ]);
    expect(await outflowLog()).toEqual([
      {
        userId: a.treasurerId,
        action: 'outflow.created',
        entity: 'Outflow',
        entityId: saved.id,
        before: null,
        after: { type: 'OUTFLOW', fundId: titheOfTithes.id, date: '2026-12-07', concept: 'Líder de alabanza: Ana Gómez', amount: '60000.00' },
      },
    ]);
  });

  it('warns, without refusing it, when the fund is left below zero', async () => {
    const saved = await recordOutflow(db, a.treasurerId, building.id, outflow({ concept: 'Cemento', amount: '80.000' }));

    expect(saved.warnings).toEqual([{ code: 'FUND_NEGATIVE', message: 'Esta salida deja el fondo «Protemplo» en −$80.000.' }]);
    expect(await getFundLedger(db, a.treasurerId, building.id)).toMatchObject({ balance: -8_000_000n, negative: true });
  });

  it('refuses the fund General, an empty concept and an amount of zero, and saves nothing', async () => {
    await expect(recordOutflow(db, a.treasurerId, general.id, outflow())).rejects.toThrow(
      'El fondo General no tiene salidas: lo que sale de él es un gasto del libro.',
    );
    await expect(recordOutflow(db, a.treasurerId, building.id, outflow({ concept: ' ', amount: '0' }))).rejects.toThrow(
      'Falta el concepto. El monto debe ser mayor que cero.',
    );
    expect(await outflowLog()).toEqual([]);
  });

  it('the database refuses an outflow of the fund General, and an amount of zero', async () => {
    const insert = (fundId: string, amount: number) =>
      asApp({ churchId: a.churchId }, (client) =>
        client.query(
          `INSERT INTO fund_entries (id, church_id, fund_id, date, concept, amount, recorded_by) VALUES ($1, $2, $3, '2026-12-07', 'Pago', $4, $5)`,
          [randomUUID(), a.churchId, fundId, amount, a.treasurerId],
        ),
      );

    await expect(insert(general.id, 1000)).rejects.toThrow(/set-aside fund/);
    await expect(insert(building.id, 0)).rejects.toThrow(/check constraint/);
  });
});

describe('editOutflow and deleteOutflow', () => {
  it('correct and delete an outflow whenever the treasurer wants, and the log keeps the before and the after', async () => {
    const saved = await recordOutflow(db, a.treasurerId, titheOfTithes.id, outflow());

    const edited = await editOutflow(db, a.treasurerId, saved.id, outflow({ date: '2026-12-08', amount: '120.000' }));
    await deleteOutflow(db, a.treasurerId, saved.id);

    expect(edited).toMatchObject({ id: saved.id, date: '2026-12-08', amount: 12_000_000n });
    expect(await getFundLedger(db, a.treasurerId, titheOfTithes.id)).toMatchObject({ rows: [], balance: 0n });
    const snapshot = { type: 'OUTFLOW', fundId: titheOfTithes.id, concept: 'Líder de alabanza: Ana Gómez' };
    expect((await outflowLog()).map(({ action, entityId, before, after }) => ({ action, entityId, before, after }))).toEqual([
      { action: 'outflow.created', entityId: saved.id, before: null, after: { ...snapshot, date: '2026-12-07', amount: '150000.00' } },
      {
        action: 'outflow.updated',
        entityId: saved.id,
        before: { ...snapshot, date: '2026-12-07', amount: '150000.00' },
        after: { ...snapshot, date: '2026-12-08', amount: '120000.00' },
      },
      { action: 'outflow.deleted', entityId: saved.id, before: { ...snapshot, date: '2026-12-08', amount: '120000.00' }, after: null },
    ]);
  });

  it('warns on a correction that leaves the fund below zero, without counting the outflow as it was', async () => {
    await closeMeeting();
    const saved = await recordOutflow(db, a.treasurerId, titheOfTithes.id, outflow({ amount: '100.000' }));

    expect((await editOutflow(db, a.treasurerId, saved.id, outflow({ amount: '100.000' }))).warnings).toEqual([]);
    expect((await editOutflow(db, a.treasurerId, saved.id, outflow({ amount: '130.000' }))).warnings).toEqual([
      { code: 'FUND_NEGATIVE', message: 'Esta salida deja el fondo «Diezmo de diezmos» en −$30.000.' },
    ]);
  });

  it('do not reach an outflow of another church', async () => {
    const theirs = await recordOutflow(db, b.treasurerId, (await listFunds(db, b.treasurerId)).find((fund) => fund.kind === 'TITHE_OF_TITHES')!.id, outflow());

    await expect(editOutflow(db, a.treasurerId, theirs.id, outflow({ amount: '1' }))).rejects.toThrow('La salida no existe.');
    await expect(deleteOutflow(db, a.treasurerId, theirs.id)).rejects.toThrow('La salida no existe.');
    await expect(deleteOutflow(db, a.treasurerId, 'no-es-un-id')).rejects.toThrow('La salida no existe.');
    expect(await outflowLog(b.churchId)).toHaveLength(1);
  });
});

describe('getFundLedger', () => {
  it('shows the old expenses of a set-aside fund, and their reversals, with the same balance the book gave', async () => {
    const praise = await createMinistry(db, a.treasurerId, { name: 'Alabanzas' });
    const meeting = await closeMeeting();
    const old = await recordExpense(db, a.treasurerId, {
      date: '2026-12-08',
      concept: 'Pago al baterista',
      amount: '40.000',
      fundId: titheOfTithes.id,
      accountId: a.cashId,
      ministryId: praise.id,
      lineItemId: '',
      relatedParty: false,
    });
    const second = await openReconciliation(db, a.treasurerId, new Date('2026-12-20T20:00:00Z'));
    await closeReconciliation(db, a.treasurerId, { reconciliationId: second.id, attendeeIds: [a.treasurerId] });
    await reverseEntry(db, a.treasurerId, old.id, { reason: 'Se pagó con una salida' }, new Date('2026-12-21T15:00:00Z'));

    const book = await getFundLedger(db, a.treasurerId, titheOfTithes.id);
    const inTheBook = (await getLedger(db, a.treasurerId)).byFund.find((fund) => fund.fundId === titheOfTithes.id)!.balance;

    expect(meeting).toBeTruthy();
    expect(book!.rows.map(({ concept, in: came, out, reconciled, reversed, reversible }) => ({ concept, in: came, out, reconciled, reversed, reversible }))).toEqual([
      { concept: 'Anulación: Pago al baterista', in: 4_000_000n, out: null, reconciled: false, reversed: false, reversible: false },
      { concept: 'Pago al baterista', in: null, out: 4_000_000n, reconciled: true, reversed: true, reversible: false },
      { concept: 'Traslado al Diezmo de diezmos · quincena del 30 de noviembre', in: 10_000_000n, out: null, reconciled: true, reversed: false, reversible: true },
    ]);
    expect(book!.balance).toBe(10_000_000n);
    expect(inTheBook).toBe(book!.balance);
  });

  it('is the treasurer’s and the pastors’, and only of a set-aside fund of their church', async () => {
    await recordOutflow(db, a.treasurerId, building.id, outflow());
    const theirs = (await listFunds(db, b.treasurerId)).find((fund) => fund.kind === 'TITHE_OF_TITHES')!;

    expect(await getFundLedger(db, a.pastorId, building.id)).toMatchObject({ fund: { name: 'Protemplo' }, balance: -15_000_000n });
    expect(await getFundLedger(db, a.treasurerId, general.id)).toBeNull();
    expect(await getFundLedger(db, a.treasurerId, theirs.id)).toBeNull();
    expect(await getFundLedger(db, a.treasurerId, 'no-es-un-id')).toBeNull();
  });
});

describe('the audit log', () => {
  it('names an outflow by its concept, with its fund resolved, to treasurer and pastor', async () => {
    const saved = await recordOutflow(db, a.treasurerId, titheOfTithes.id, outflow());
    await deleteOutflow(db, a.treasurerId, saved.id);

    const [deleted, created] = (await listAuditLog(db, a.pastorId)).rows;
    expect(created).toMatchObject({ entity: 'Outflow', what: 'Líder de alabanza: Ana Gómez', label: { sentence: 'registró una salida' } });
    expect(created.changes).toContainEqual({ field: 'Fondo', before: null, after: 'Diezmo de diezmos' });
    expect(deleted).toMatchObject({ what: 'Líder de alabanza: Ana Gómez', label: { sentence: 'borró una salida' } });
  });
});

describe('the reconciliation and the outflows', () => {
  it('closing a reconciliation takes no outflow, and its minutes do not change with them', async () => {
    await closeMeeting();
    const before = await recordOutflow(db, a.treasurerId, titheOfTithes.id, outflow({ date: '2026-12-10', amount: '30.000' }));
    const second = await openReconciliation(db, a.treasurerId, new Date('2026-12-20T20:00:00Z'));
    await closeReconciliation(db, a.treasurerId, { reconciliationId: second.id, attendeeIds: [a.treasurerId] });
    const minutes = await getMinutes(db, a.treasurerId, second.id);

    await recordOutflow(db, a.treasurerId, titheOfTithes.id, outflow({ date: '2026-12-21', amount: '20.000' }));
    await editOutflow(db, a.treasurerId, before.id, outflow({ date: '2026-12-10', amount: '35.000' }));

    const closed = (await auditLog(a.churchId)).find((entry) => entry.action === 'reconciliation.closed' && entry.entityId === second.id)!;
    expect(closed.after.entryIds).not.toContain(before.id);
    expect(await getMinutes(db, a.treasurerId, second.id)).toEqual(minutes);
  });
});

describe('the pastor', () => {
  it('cannot record, correct or delete an outflow', async () => {
    const saved = await recordOutflow(db, a.treasurerId, titheOfTithes.id, outflow());

    await expect(recordOutflow(db, a.pastorId, titheOfTithes.id, outflow())).rejects.toThrow(NotAllowedError);
    await expect(editOutflow(db, a.pastorId, saved.id, outflow({ amount: '1' }))).rejects.toThrow(NotAllowedError);
    await expect(deleteOutflow(db, a.pastorId, saved.id)).rejects.toThrow(NotAllowedError);
    expect(await outflowLog()).toHaveLength(1);
  });
});

describe('a fund with outflows', () => {
  it('is not deleted, only deactivated, as one with entries', async () => {
    await recordOutflow(db, a.treasurerId, building.id, outflow());

    await expect(deleteFund(db, a.treasurerId, building.id)).rejects.toThrow('El fondo «Protemplo» tiene movimientos: no se puede borrar, solo desactivar.');
  });
});
