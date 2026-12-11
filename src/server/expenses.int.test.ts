import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  createFund,
  createLineItem,
  createMember,
  listFunds,
  createMinistry,
  deleteLineItem,
  deleteMinistry,
  getLedger,
  listMinistries,
  NotAllowedError,
  recordExpense,
  recordIncome,
  setMinistryActive,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let offerings: { id: string };
let building: { id: string };
let infantil: { id: string };
let cleaning: { id: string };

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  offerings = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;
  building = await createFund(db, a.treasurerId, { name: 'Protemplo' });
  infantil = await createMinistry(db, a.treasurerId, { name: 'Infantil' });
  cleaning = await createLineItem(db, a.treasurerId, { name: 'Aseo' });
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const entryLog = async (churchId: string) => (await auditLog(churchId)).filter((entry) => entry.entity === 'Entry');

const income = (fundId: string, extra: Partial<Parameters<typeof recordIncome>[2]> = {}) => ({
  date: '2026-12-06',
  concept: 'Ofrenda culto dominical',
  amount: '500.000',
  fundId,
  accountId: a.cashId,
  ...extra,
});

const expense = (fundId: string, ministryId: string, extra: Partial<Parameters<typeof recordExpense>[2]> = {}) => ({
  date: '2026-12-08',
  concept: 'Pago del aseo del templo',
  amount: '120.000',
  fundId,
  accountId: a.cashId,
  ministryId,
  lineItemId: '',
  relatedParty: false,
  ...extra,
});

describe('an expense and the member', () => {
  it('never asks for a member, not even from the fund General, and carries none', async () => {
    const tithes = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;

    const entry = await recordExpense(db, a.treasurerId, expense(tithes.id, infantil.id));

    expect(entry).toMatchObject({ type: 'EXPENSE', memberId: null });
  });

  it('the database refuses a member on an expense', async () => {
    const member = await createMember(db, a.treasurerId, { name: 'Rincón Ortega', type: 'FAMILY' });

    const insert = asApp({ churchId: a.churchId }, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, account_id, ministry_id, member_id, recorded_by)
         VALUES ($1, $2, 'EXPENSE', '2026-12-06', 'Gasto con miembro', 1000, $3, (SELECT id FROM money_accounts WHERE kind = 'CASH'), $4, $5, $6)`,
        [randomUUID(), a.churchId, offerings.id, infantil.id, member.id, a.treasurerId],
      ),
    );

    await expect(insert).rejects.toThrow(/check constraint/);
  });
});

describe('recordExpense', () => {
  it('records an expense and the ledger lowers the balance of the fund General and its account', async () => {
    await recordIncome(db, a.treasurerId, income(offerings.id, { incomeClass: 'OFFERING' }));
    await recordIncome(db, a.treasurerId, income(offerings.id, { incomeClass: 'OFFERING', concept: 'Transferencia', amount: '200.000', accountId: a.nequiId }));

    await recordExpense(db, a.treasurerId, expense(offerings.id, infantil.id, { lineItemId: cleaning.id }));
    await recordExpense(
      db,
      a.treasurerId,
      expense(offerings.id, infantil.id, { concept: 'Materiales', amount: '50.000', accountId: a.nequiId, date: '2026-12-09' }),
    );

    const book = await getLedger(db, a.treasurerId);

    expect(book.rows[2]).toMatchObject({
      date: '2026-12-08',
      concept: 'Pago del aseo del templo',
      income: null,
      expense: 12_000_000n,
      ministryName: 'Infantil',
      lineItemName: 'Aseo',
      relatedParty: false,
      balance: 58_000_000n,
    });
    expect(book.byAccount.map((item) => [item.name, item.balance])).toEqual([
      ['Efectivo', 38_000_000n],
      ['Nequi del tesorero', 15_000_000n],
    ]);
    expect(book.total).toBe(53_000_000n);
  });

  it('keeps the amount exact in the database, as a positive Decimal(14,2)', async () => {
    await recordExpense(db, a.treasurerId, expense(offerings.id, infantil.id, { amount: '1.234.567' }));

    const rows = await asApp({ churchId: a.churchId }, async (client) =>
      (await client.query(`SELECT type, amount::text AS amount FROM entries`)).rows,
    );
    expect(rows).toEqual([{ type: 'EXPENSE', amount: '1234567.00' }]);
  });

  it('lets the fund General go below zero: it saves, and the ledger shows the negative balance', async () => {
    await recordExpense(db, a.treasurerId, expense(offerings.id, infantil.id, { amount: '80.000' }));

    expect((await getLedger(db, a.treasurerId)).total).toBe(-8_000_000n);
  });

  it('refuses an expense of a set-aside fund: what leaves it is an outflow, in the book of the fund (issue 173)', async () => {
    await expect(recordExpense(db, a.treasurerId, expense(building.id, infantil.id))).rejects.toMatchObject({
      errors: ['El gasto sale del fondo General: lo que sale de un fondo apartado es una salida, en el libro del fondo.'],
    });
    expect(await entryLog(a.churchId)).toEqual([]);
  });

  it('lists apart the payments to a related party', async () => {
    await recordExpense(db, a.treasurerId, expense(offerings.id, infantil.id, { concept: 'Pago aseo', relatedParty: true }));
    await recordExpense(db, a.treasurerId, expense(offerings.id, infantil.id, { concept: 'Compra papelería', amount: '30.000' }));

    const { relatedParty, rows } = await getLedger(db, a.pastorId);

    expect(rows).toHaveLength(2);
    expect(relatedParty.rows.map((row) => row.concept)).toEqual(['Pago aseo']);
    expect(relatedParty.total).toBe(12_000_000n);
  });

  it('records the expense in the audit log, in the same transaction', async () => {
    const entry = await recordExpense(db, a.treasurerId, expense(offerings.id, infantil.id, { lineItemId: cleaning.id, relatedParty: true }));

    expect(await entryLog(a.churchId)).toEqual([
      {
        userId: a.treasurerId,
        action: 'entry.created',
        entity: 'Entry',
        entityId: entry.id,
        before: null,
        after: {
          type: 'EXPENSE',
          date: '2026-12-08',
          concept: 'Pago del aseo del templo',
          amount: '120000.00',
          fundId: offerings.id,
          accountId: a.cashId,
          memberId: null,
          ministryId: infantil.id,
          lineItemId: cleaning.id,
          relatedParty: true,
        },
      },
    ]);
  });

  it('rejects an invalid expense without saving it or logging it', async () => {
    const attempt = recordExpense(db, a.treasurerId, expense(offerings.id, '', { amount: '12,5', concept: '' }));

    await expect(attempt).rejects.toMatchObject({
      errors: ['Falta el concepto.', 'El monto debe ser en pesos enteros, como 150.000.', 'Elija el ministerio.'],
    });
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
    expect(await entryLog(a.churchId)).toEqual([]);
  });

  it('rejects an inactive ministry', async () => {
    await setMinistryActive(db, a.treasurerId, infantil.id, false);

    await expect(recordExpense(db, a.treasurerId, expense(offerings.id, infantil.id))).rejects.toMatchObject({
      errors: ['El ministerio «Infantil» está inactivo: actívelo o elija otro.'],
    });
  });

  it('does not let a pastor record, though the pastor reads the ledger', async () => {
    await expect(recordExpense(db, a.pastorId, expense(offerings.id, infantil.id))).rejects.toThrow(NotAllowedError);

    expect((await getLedger(db, a.pastorId)).rows).toEqual([]);
    expect(await entryLog(a.churchId)).toEqual([]);
  });

  it('does not let a user without a church record', async () => {
    await expect(recordExpense(db, 'usuario-sin-iglesia', expense(offerings.id, infantil.id))).rejects.toThrow(NotAllowedError);
  });
});

describe('a ministry or a line item with expenses', () => {
  it('is not deleted, only deactivated', async () => {
    await recordExpense(db, a.treasurerId, expense(offerings.id, infantil.id, { lineItemId: cleaning.id }));

    await expect(deleteMinistry(db, a.treasurerId, infantil.id)).rejects.toMatchObject({
      errors: ['El ministerio «Infantil» tiene movimientos: no se puede borrar, solo desactivar.'],
    });
    await expect(deleteLineItem(db, a.treasurerId, cleaning.id)).rejects.toMatchObject({
      errors: ['El rubro «Aseo» tiene movimientos: no se puede borrar, solo desactivar.'],
    });
    expect((await listMinistries(db, a.treasurerId)).map((ministry) => ministry.name)).toContain('Infantil');
  });

  it('cannot be deleted in the database either (ON DELETE RESTRICT)', async () => {
    await recordExpense(db, a.treasurerId, expense(offerings.id, infantil.id, { lineItemId: cleaning.id }));

    const ministry = asApp({ churchId: a.churchId }, (client) => client.query('DELETE FROM ministries WHERE id = $1', [infantil.id]));
    const lineItem = asApp({ churchId: a.churchId }, (client) => client.query('DELETE FROM line_items WHERE id = $1', [cleaning.id]));

    await expect(ministry).rejects.toThrow(/foreign key/);
    await expect(lineItem).rejects.toThrow(/foreign key/);
  });

  it('one without expenses is still deleted', async () => {
    await recordExpense(db, a.treasurerId, expense(offerings.id, infantil.id));
    const unused = await createMinistry(db, a.treasurerId, { name: 'Damas' });

    await deleteMinistry(db, a.treasurerId, unused.id);
    await deleteLineItem(db, a.treasurerId, cleaning.id);

    expect((await listMinistries(db, a.treasurerId)).map((ministry) => ministry.name)).not.toContain('Damas');
  });
});

describe('the entries table', () => {
  const insert = (churchId: string, values: { type: string; ministryId: string | null; fundId: string; recordedBy: string; lineItemId?: string | null }) =>
    asApp({ churchId: a.churchId }, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, income_class, account_id, recorded_by, ministry_id, line_item_id)
         VALUES ($1, $2, $3::"EntryType", '2026-12-08', 'Directo', 1000, $4, $5, (SELECT id FROM money_accounts WHERE kind = 'CASH'), $6, $7, $8)`,
        // An income of the fund General is an offering here: what is refused is the rest.
        [randomUUID(), churchId, values.type, values.fundId, values.type === 'INCOME' ? 'OFFERING' : null, values.recordedBy, values.ministryId, values.lineItemId ?? null],
      ),
    );

  it('refuses an expense without a ministry and an income with one, whatever the app sends', async () => {
    await expect(insert(a.churchId, { type: 'EXPENSE', ministryId: null, fundId: offerings.id, recordedBy: a.treasurerId })).rejects.toThrow(/check constraint/);
    await expect(insert(a.churchId, { type: 'INCOME', ministryId: infantil.id, fundId: offerings.id, recordedBy: a.treasurerId })).rejects.toThrow(/check constraint/);
    await expect(
      insert(a.churchId, { type: 'INCOME', ministryId: null, lineItemId: cleaning.id, fundId: offerings.id, recordedBy: a.treasurerId }),
    ).rejects.toThrow(/check constraint/);
  });
});

describe('with two churches', () => {
  let b: Church;
  let fundOfB: { id: string };
  let ministryOfB: { id: string };
  let lineItemOfB: { id: string };

  beforeEach(async () => {
    b = await makeChurch(db, 'Iglesia B');
    fundOfB = (await listFunds(db, b.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;
    ministryOfB = await createMinistry(db, b.treasurerId, { name: 'Infantil' });
    lineItemOfB = await createLineItem(db, b.treasurerId, { name: 'Aseo' });
    await recordExpense(db, b.treasurerId, expense(fundOfB.id, ministryOfB.id, { concept: 'Gasto de B', amount: '70.000', accountId: b.cashId }));
  });

  it('each church sees only its own expenses and related-party payments', async () => {
    await recordExpense(db, a.treasurerId, expense(offerings.id, infantil.id, { concept: 'Gasto de A', relatedParty: true }));

    const ofA = await getLedger(db, a.treasurerId);
    const ofB = await getLedger(db, b.pastorId);

    expect(ofA.rows.map((row) => row.concept)).toEqual(['Gasto de A']);
    expect(ofA.relatedParty.rows).toHaveLength(1);
    expect(ofB.rows.map((row) => row.concept)).toEqual(['Gasto de B']);
    expect(ofB.relatedParty.rows).toEqual([]);
    expect(ofB.total).toBe(-7_000_000n);
  });

  it('a treasurer cannot spend with a ministry, a line item or a fund of another church, even with their ids', async () => {
    await expect(recordExpense(db, a.treasurerId, expense(offerings.id, ministryOfB.id))).rejects.toMatchObject({
      errors: ['El ministerio no existe.'],
    });
    await expect(recordExpense(db, a.treasurerId, expense(offerings.id, infantil.id, { lineItemId: lineItemOfB.id }))).rejects.toMatchObject({
      errors: ['El rubro no existe.'],
    });
    await expect(recordExpense(db, a.treasurerId, expense(fundOfB.id, infantil.id))).rejects.toMatchObject({
      errors: ['El fondo no existe.'],
    });
    expect(await entryLog(a.churchId)).toEqual([]);
  });

  it('the database refuses an expense of one church pointing to a ministry or a line item of another', async () => {
    const insert = (ministryId: string, lineItemId: string | null) =>
      asApp({ churchId: a.churchId }, (client) =>
        client.query(
          `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, account_id, recorded_by, ministry_id, line_item_id)
           VALUES ($1, $2, 'EXPENSE', '2026-12-08', 'Cruzado', 1000, $3, (SELECT id FROM money_accounts WHERE kind = 'CASH'), $4, $5, $6)`,
          [randomUUID(), a.churchId, offerings.id, a.treasurerId, ministryId, lineItemId],
        ),
      );

    await expect(insert(ministryOfB.id, null)).rejects.toThrow(/foreign key/);
    await expect(insert(infantil.id, lineItemOfB.id)).rejects.toThrow(/foreign key/);
  });
});
