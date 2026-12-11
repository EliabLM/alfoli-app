import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { oldEntry } from '@/test/old-entries';
import { createDb } from './db';
import {
  createFund,
  getFundLedger,
  getLedger,
  listFunds,
  NotAllowedError,
  recordAccountTransfer,
  recordIncome,
} from './treasury';

// The Libro records only the transfer between accounts, of the fund General
// (issue 173): the transfer between funds is the distribution of a closing.
// The ones here between funds were recorded before, and the database keeps them.

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let general: { id: string };
let building: { id: string };

const generalOf = async (userId: string) => (await listFunds(db, userId)).find((fund) => fund.kind === 'GENERAL')!;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  general = await generalOf(a.treasurerId);
  building = await createFund(db, a.treasurerId, { name: 'Destino' });
  const offering = { date: '2026-12-06', fundId: general.id, incomeClass: 'OFFERING' as const };
  await recordIncome(db, a.treasurerId, { ...offering, concept: 'Ofrenda en efectivo', amount: '500.000', accountId: a.cashId });
  await recordIncome(db, a.treasurerId, { ...offering, concept: 'Ofrenda por transferencia', amount: '200.000', accountId: a.nequiId });
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const transferLog = async (churchId: string) =>
  (await auditLog(churchId)).filter((entry) => entry.entity === 'Entry' && entry.after?.type !== 'INCOME');

/** A transfer between funds recorded before issue 173, pending. */
const oldFundTransfer = (church: Church, fundId: string, toFundId: string, concept = 'Traslado a protemplo', amount = '100000.00') =>
  oldEntry(church, { type: 'FUND_TRANSFER', date: '2026-12-09', concept, amount, fundId, toFundId, accountId: church.cashId });

const accountTransfer = (fundId: string, extra: Partial<Parameters<typeof recordAccountTransfer>[2]> = {}) => ({
  date: '2026-12-09',
  concept: 'Consignación del efectivo',
  amount: '300.000',
  fundId,
  fromAccountId: a.cashId,
  toAccountId: a.nequiId,
  ...extra,
});

describe('recordAccountTransfer', () => {
  it('moves money between two accounts: their balances change, the total does not', async () => {
    const before = await getLedger(db, a.treasurerId);

    await recordAccountTransfer(db, a.treasurerId, accountTransfer(general.id));

    const book = await getLedger(db, a.treasurerId);
    expect(book.byAccount).toEqual([
      { accountId: a.cashId, name: 'Efectivo', active: true, balance: 20_000_000n },
      { accountId: a.nequiId, name: 'Nequi del tesorero', active: true, balance: 50_000_000n },
    ]);
    expect(book.total).toBe(before.total);
  });

  it('is one row of the ledger with the account of origin and the account of destination', async () => {
    await recordAccountTransfer(db, a.treasurerId, accountTransfer(general.id, { fromAccountId: a.nequiId, toAccountId: a.cashId, amount: '50.000' }));

    const { rows } = await getLedger(db, a.pastorId);

    expect(rows[2]).toMatchObject({
      type: 'ACCOUNT_TRANSFER',
      amount: 5_000_000n,
      fundName: 'General',
      accountId: a.nequiId,
      accountName: 'Nequi del tesorero',
      income: null,
      expense: null,
      transfer: { toFundName: null, toAccountId: a.cashId, toAccountName: 'Efectivo' },
    });
  });

  it('records the transfer in the audit log, in the same transaction', async () => {
    const entry = await recordAccountTransfer(db, a.treasurerId, accountTransfer(general.id));

    expect(await transferLog(a.churchId)).toEqual([
      {
        userId: a.treasurerId,
        action: 'entry.created',
        entity: 'Entry',
        entityId: entry.id,
        before: null,
        after: {
          type: 'ACCOUNT_TRANSFER',
          date: '2026-12-09',
          concept: 'Consignación del efectivo',
          amount: '300000.00',
          fundId: general.id,
          accountId: a.cashId,
          toAccountId: a.nequiId,
        },
      },
    ]);
  });

  it('rejects a transfer from an account to itself without saving it or logging it', async () => {
    await expect(recordAccountTransfer(db, a.treasurerId, accountTransfer(general.id, { toAccountId: a.cashId }))).rejects.toMatchObject({
      errors: ['La cuenta de origen y la de destino deben ser distintas.'],
    });
    expect(await transferLog(a.churchId)).toEqual([]);
  });

  it('does not let a pastor record', async () => {
    await expect(recordAccountTransfer(db, a.pastorId, accountTransfer(general.id))).rejects.toThrow(NotAllowedError);
    expect(await transferLog(a.churchId)).toEqual([]);
  });
});

describe('the entries table, for transfers', () => {
  const insert = (values: { type: string; fundId: string; toFundId?: string | null; toAccountId?: string | null }) =>
    asApp({ churchId: a.churchId }, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, account_id, recorded_by, to_fund_id, to_account_id)
         VALUES ($1, $2, $3::"EntryType", '2026-12-09', 'Directo', 1000, $4, $5, $6, $7, $8)`,
        [randomUUID(), a.churchId, values.type, values.fundId, a.cashId, a.treasurerId, values.toFundId ?? null, values.toAccountId ?? null],
      ),
    );

  it('refuses a transfer without its destination, to the same place, or with the destination of the other kind', async () => {
    await expect(insert({ type: 'FUND_TRANSFER', fundId: general.id })).rejects.toThrow(/check constraint/);
    await expect(insert({ type: 'FUND_TRANSFER', fundId: general.id, toFundId: general.id })).rejects.toThrow(/check constraint/);
    await expect(insert({ type: 'FUND_TRANSFER', fundId: general.id, toFundId: building.id, toAccountId: a.nequiId })).rejects.toThrow(/check constraint/);
    await expect(insert({ type: 'ACCOUNT_TRANSFER', fundId: general.id })).rejects.toThrow(/check constraint/);
    await expect(insert({ type: 'ACCOUNT_TRANSFER', fundId: general.id, toAccountId: a.cashId })).rejects.toThrow(/check constraint/);
    await expect(insert({ type: 'ACCOUNT_TRANSFER', fundId: general.id, toAccountId: a.nequiId, toFundId: building.id })).rejects.toThrow(/check constraint/);
  });

  it('refuses a destination on an income', async () => {
    // In a set-aside fund, as an old income: one of the General would fail first for its missing class.
    await expect(insert({ type: 'INCOME', fundId: building.id, toFundId: general.id })).rejects.toThrow(/check constraint/);
    await expect(insert({ type: 'INCOME', fundId: building.id, toAccountId: a.nequiId })).rejects.toThrow(/check constraint/);
  });

  it('accepts the two transfers when they are well formed', async () => {
    await insert({ type: 'FUND_TRANSFER', fundId: general.id, toFundId: building.id });
    await insert({ type: 'ACCOUNT_TRANSFER', fundId: general.id, toAccountId: a.nequiId });
  });

  it('a fund with transfers into it cannot be deleted in the database (ON DELETE RESTRICT)', async () => {
    await oldFundTransfer(a, general.id, building.id);

    const attempt = asApp({ churchId: a.churchId }, (client) => client.query('DELETE FROM funds WHERE id = $1', [building.id]));

    await expect(attempt).rejects.toThrow(/foreign key/);
  });
});

describe('with two churches', () => {
  let b: Church;
  let fundOfB: { id: string };
  let otherFundOfB: { id: string };

  beforeEach(async () => {
    b = await makeChurch(db, 'Iglesia B');
    fundOfB = await generalOf(b.treasurerId);
    otherFundOfB = await createFund(db, b.treasurerId, { name: 'Destino' });
    await oldFundTransfer(b, fundOfB.id, otherFundOfB.id, 'Traslado de B', '70000.00');
    await recordAccountTransfer(db, b.treasurerId, accountTransfer(fundOfB.id, { concept: 'Consignación de B', fromAccountId: b.cashId, toAccountId: b.nequiId }));
  });

  it('each church sees only its own transfers and balances', async () => {
    const ofA = await getLedger(db, a.pastorId);
    const ofB = await getLedger(db, b.pastorId);

    expect(ofA.rows.map((row) => row.concept)).toEqual(['Ofrenda en efectivo', 'Ofrenda por transferencia']);
    expect(ofB.rows.map((row) => row.concept)).toEqual(['Traslado de B', 'Consignación de B']);
    expect(ofB.total).toBe(-7_000_000n);
    expect(await getFundLedger(db, b.pastorId, otherFundOfB.id)).toMatchObject({ balance: 7_000_000n });
    expect(await getFundLedger(db, a.pastorId, otherFundOfB.id)).toBeNull();
  });

  it('a treasurer cannot move money with a fund of another church, even with its id', async () => {
    await expect(recordAccountTransfer(db, a.treasurerId, accountTransfer(fundOfB.id))).rejects.toMatchObject({
      errors: ['El fondo no existe.'],
    });
    expect(await transferLog(a.churchId)).toEqual([]);
  });

  it('the database refuses a transfer of one church pointing to a fund of destination of another', async () => {
    const attempt = asApp({ churchId: a.churchId }, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, account_id, recorded_by, to_fund_id)
         VALUES ($1, $2, 'FUND_TRANSFER', '2026-12-09', 'Cruzado', 1000, $3, (SELECT id FROM money_accounts WHERE kind = 'CASH'), $4, $5)`,
        [randomUUID(), a.churchId, general.id, a.treasurerId, otherFundOfB.id],
      ),
    );

    await expect(attempt).rejects.toThrow(/foreign key/);
  });
});
