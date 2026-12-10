import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  createFund,
  getLedger,
  NotAllowedError,
  recordAccountTransfer,
  recordFundTransfer,
  recordIncome,
  setFundActive,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let offerings: { id: string };
let building: { id: string };

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  offerings = await createFund(db, a.treasurerId, { name: 'Origen' });
  building = await createFund(db, a.treasurerId, { name: 'Destino' });
  await recordIncome(db, a.treasurerId, { date: '2026-12-06', concept: 'Ofrenda en efectivo', amount: '500.000', fundId: offerings.id, accountId: a.cashId });
  await recordIncome(db, a.treasurerId, { date: '2026-12-06', concept: 'Ofrenda por transferencia', amount: '200.000', fundId: offerings.id, accountId: a.nequiId });
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const transferLog = async (churchId: string) =>
  (await auditLog(churchId)).filter((entry) => entry.entity === 'Entry' && entry.after?.type !== 'INCOME');

const fundTransfer = (fromFundId: string, toFundId: string, extra: Partial<Parameters<typeof recordFundTransfer>[2]> = {}) => ({
  date: '2026-12-09',
  concept: 'Traslado a protemplo',
  amount: '100.000',
  fromFundId,
  toFundId,
  accountId: a.cashId,
  ...extra,
});

const accountTransfer = (fundId: string, extra: Partial<Parameters<typeof recordAccountTransfer>[2]> = {}) => ({
  date: '2026-12-09',
  concept: 'Consignación del efectivo',
  amount: '300.000',
  fundId,
  fromAccountId: a.cashId,
  toAccountId: a.nequiId,
  ...extra,
});

describe('recordFundTransfer', () => {
  it('moves money between two funds: their balances change, the total and the accounts do not', async () => {
    const before = await getLedger(db, a.treasurerId);

    await recordFundTransfer(db, a.treasurerId, fundTransfer(offerings.id, building.id));

    const book = await getLedger(db, a.treasurerId);
    expect(book.byFund).toContainEqual({ fundId: offerings.id, name: 'Origen', balance: 60_000_000n });
    expect(book.byFund).toContainEqual({ fundId: building.id, name: 'Destino', balance: 10_000_000n });
    expect(book.total).toBe(before.total);
    expect(book.byAccount).toEqual(before.byAccount);
  });

  it('is one row of the ledger, neither income nor expense, with its origin and destination', async () => {
    await recordFundTransfer(db, a.treasurerId, fundTransfer(offerings.id, building.id));

    const { rows } = await getLedger(db, a.pastorId);

    expect(rows).toHaveLength(3);
    expect(rows[2]).toMatchObject({
      type: 'FUND_TRANSFER',
      amount: 10_000_000n,
      date: '2026-12-09',
      concept: 'Traslado a protemplo',
      fundName: 'Origen',
      income: null,
      expense: null,
      balance: 70_000_000n,
      transfer: { toFundName: 'Destino', toAccountId: null, toAccountName: null },
    });
  });

  it('keeps the amount exact in the database, as a positive Decimal(14,2)', async () => {
    await recordFundTransfer(db, a.treasurerId, fundTransfer(offerings.id, building.id, { amount: '1.234.567' }));

    const rows = await asApp({ churchId: a.churchId }, async (client) =>
      (await client.query(`SELECT amount::text AS amount, to_fund_id AS "toFundId" FROM entries WHERE type::text = 'FUND_TRANSFER'`)).rows,
    );
    expect(rows).toEqual([{ amount: '1234567.00', toFundId: building.id }]);
  });

  it('lets the fund of origin go below zero: it saves, and the ledger shows the negative balance', async () => {
    await recordFundTransfer(db, a.treasurerId, fundTransfer(building.id, offerings.id, { amount: '80.000' }));

    expect((await getLedger(db, a.treasurerId)).byFund).toContainEqual({ fundId: building.id, name: 'Destino', balance: -8_000_000n });
  });

  it('records the transfer in the audit log, in the same transaction', async () => {
    const entry = await recordFundTransfer(db, a.treasurerId, fundTransfer(offerings.id, building.id));

    expect(await transferLog(a.churchId)).toEqual([
      {
        userId: a.treasurerId,
        action: 'entry.created',
        entity: 'Entry',
        entityId: entry.id,
        before: null,
        after: {
          type: 'FUND_TRANSFER',
          date: '2026-12-09',
          concept: 'Traslado a protemplo',
          amount: '100000.00',
          fundId: offerings.id,
          toFundId: building.id,
          accountId: a.cashId,
        },
      },
    ]);
  });

  it('rejects an invalid transfer without saving it or logging it', async () => {
    const attempt = recordFundTransfer(db, a.treasurerId, fundTransfer(offerings.id, offerings.id, { amount: '12,5', concept: '' }));

    await expect(attempt).rejects.toMatchObject({
      errors: ['Falta el concepto.', 'El monto debe ser en pesos enteros, como 150.000.', 'El fondo de origen y el de destino deben ser distintos.'],
    });
    expect((await getLedger(db, a.treasurerId)).rows).toHaveLength(2);
    expect(await transferLog(a.churchId)).toEqual([]);
  });

  it('rejects an inactive fund of destination', async () => {
    await setFundActive(db, a.treasurerId, building.id, false);

    await expect(recordFundTransfer(db, a.treasurerId, fundTransfer(offerings.id, building.id))).rejects.toMatchObject({
      errors: ['El fondo «Destino» está inactivo: actívelo o elija otro.'],
    });
  });

  it('does not let a pastor record, though the pastor reads the ledger', async () => {
    await expect(recordFundTransfer(db, a.pastorId, fundTransfer(offerings.id, building.id))).rejects.toThrow(NotAllowedError);

    expect(await transferLog(a.churchId)).toEqual([]);
  });

  it('does not let a user without a church record', async () => {
    await expect(recordFundTransfer(db, 'usuario-sin-iglesia', fundTransfer(offerings.id, building.id))).rejects.toThrow(NotAllowedError);
  });
});

describe('recordAccountTransfer', () => {
  it('moves money between two accounts: their balances change, the fund and the total do not', async () => {
    const before = await getLedger(db, a.treasurerId);

    await recordAccountTransfer(db, a.treasurerId, accountTransfer(offerings.id));

    const book = await getLedger(db, a.treasurerId);
    expect(book.byAccount).toEqual([
      { accountId: a.cashId, name: 'Efectivo', active: true, balance: 20_000_000n },
      { accountId: a.nequiId, name: 'Nequi del tesorero', active: true, balance: 50_000_000n },
    ]);
    expect(book.byFund).toEqual(before.byFund);
    expect(book.total).toBe(before.total);
  });

  it('is one row of the ledger with the account of origin and the account of destination', async () => {
    await recordAccountTransfer(db, a.treasurerId, accountTransfer(offerings.id, { fromAccountId: a.nequiId, toAccountId: a.cashId, amount: '50.000' }));

    const { rows } = await getLedger(db, a.pastorId);

    expect(rows[2]).toMatchObject({
      type: 'ACCOUNT_TRANSFER',
      amount: 5_000_000n,
      fundName: 'Origen',
      accountId: a.nequiId,
      accountName: 'Nequi del tesorero',
      income: null,
      expense: null,
      transfer: { toFundName: null, toAccountId: a.cashId, toAccountName: 'Efectivo' },
    });
  });

  it('records the transfer in the audit log, in the same transaction', async () => {
    const entry = await recordAccountTransfer(db, a.treasurerId, accountTransfer(offerings.id));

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
          fundId: offerings.id,
          accountId: a.cashId,
          toAccountId: a.nequiId,
        },
      },
    ]);
  });

  it('rejects a transfer from an account to itself without saving it or logging it', async () => {
    await expect(recordAccountTransfer(db, a.treasurerId, accountTransfer(offerings.id, { toAccountId: a.cashId }))).rejects.toMatchObject({
      errors: ['La cuenta de origen y la de destino deben ser distintas.'],
    });
    expect(await transferLog(a.churchId)).toEqual([]);
  });

  it('does not let a pastor record', async () => {
    await expect(recordAccountTransfer(db, a.pastorId, accountTransfer(offerings.id))).rejects.toThrow(NotAllowedError);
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
    await expect(insert({ type: 'FUND_TRANSFER', fundId: offerings.id })).rejects.toThrow(/check constraint/);
    await expect(insert({ type: 'FUND_TRANSFER', fundId: offerings.id, toFundId: offerings.id })).rejects.toThrow(/check constraint/);
    await expect(insert({ type: 'FUND_TRANSFER', fundId: offerings.id, toFundId: building.id, toAccountId: a.nequiId })).rejects.toThrow(/check constraint/);
    await expect(insert({ type: 'ACCOUNT_TRANSFER', fundId: offerings.id })).rejects.toThrow(/check constraint/);
    await expect(insert({ type: 'ACCOUNT_TRANSFER', fundId: offerings.id, toAccountId: a.cashId })).rejects.toThrow(/check constraint/);
    await expect(insert({ type: 'ACCOUNT_TRANSFER', fundId: offerings.id, toAccountId: a.nequiId, toFundId: building.id })).rejects.toThrow(/check constraint/);
  });

  it('refuses a destination on an income', async () => {
    await expect(insert({ type: 'INCOME', fundId: offerings.id, toFundId: building.id })).rejects.toThrow(/check constraint/);
    await expect(insert({ type: 'INCOME', fundId: offerings.id, toAccountId: a.nequiId })).rejects.toThrow(/check constraint/);
  });

  it('accepts the two transfers when they are well formed', async () => {
    await insert({ type: 'FUND_TRANSFER', fundId: offerings.id, toFundId: building.id });
    await insert({ type: 'ACCOUNT_TRANSFER', fundId: offerings.id, toAccountId: a.nequiId });
  });

  it('a fund with transfers into it cannot be deleted in the database (ON DELETE RESTRICT)', async () => {
    await recordFundTransfer(db, a.treasurerId, fundTransfer(offerings.id, building.id));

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
    fundOfB = await createFund(db, b.treasurerId, { name: 'Origen' });
    otherFundOfB = await createFund(db, b.treasurerId, { name: 'Destino' });
    await recordFundTransfer(db, b.treasurerId, fundTransfer(fundOfB.id, otherFundOfB.id, { concept: 'Traslado de B', amount: '70.000', accountId: b.cashId }));
    await recordAccountTransfer(db, b.treasurerId, accountTransfer(fundOfB.id, { concept: 'Consignación de B', fromAccountId: b.cashId, toAccountId: b.nequiId }));
  });

  it('each church sees only its own transfers and balances', async () => {
    const ofA = await getLedger(db, a.pastorId);
    const ofB = await getLedger(db, b.pastorId);

    expect(ofA.rows.map((row) => row.concept)).toEqual(['Ofrenda en efectivo', 'Ofrenda por transferencia']);
    expect(ofB.rows.map((row) => row.concept)).toEqual(['Traslado de B', 'Consignación de B']);
    expect(ofB.byFund).toContainEqual({ fundId: otherFundOfB.id, name: 'Destino', balance: 7_000_000n });
    expect(ofA.byFund.map((fund) => fund.fundId)).not.toContain(otherFundOfB.id);
  });

  it('a treasurer cannot move money with a fund of another church, even with its id', async () => {
    await expect(recordFundTransfer(db, a.treasurerId, fundTransfer(offerings.id, fundOfB.id))).rejects.toMatchObject({
      errors: ['El fondo de destino no existe.'],
    });
    await expect(recordFundTransfer(db, a.treasurerId, fundTransfer(fundOfB.id, offerings.id))).rejects.toMatchObject({
      errors: ['El fondo de origen no existe.'],
    });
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
        [randomUUID(), a.churchId, offerings.id, a.treasurerId, fundOfB.id],
      ),
    );

    await expect(attempt).rejects.toThrow(/foreign key/);
  });
});
