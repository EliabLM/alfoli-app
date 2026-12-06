import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import { createFund, deleteFund, getLedger, listFunds, NotAllowedError, recordIncome, setFundActive } from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let offerings: { id: string };
let building: { id: string };

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  offerings = await createFund(db, a.treasurerId, { name: 'Ofrendas' });
  building = await createFund(db, a.treasurerId, { name: 'Protemplo' });
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

/** Audit entries of the ledger only (the funds of beforeEach are logged too). */
const entryLog = async (churchId: string) => (await auditLog(churchId)).filter((entry) => entry.entity === 'Entry');

/** Amounts as the database keeps them, by concept. */
const storedAmounts = (churchId: string) =>
  asApp({ churchId }, async (client) =>
    (await client.query(`SELECT concept, amount::text AS amount FROM entries ORDER BY concept`)).rows,
  );

const offering = (fundId: string, extra: Partial<Parameters<typeof recordIncome>[2]> = {}) => ({
  date: '2026-12-06',
  concept: 'Ofrenda culto dominical',
  amount: '150.000',
  fundId,
  channel: 'CASH',
  ...extra,
});

describe('recordIncome', () => {
  it('records a cash offering and a transfer, and the ledger shows them with their balances', async () => {
    await recordIncome(db, a.treasurerId, offering(offerings.id));
    await recordIncome(
      db,
      a.treasurerId,
      offering(building.id, { date: '2026-12-07', concept: 'Transferencia protemplo', amount: '80.000', channel: 'TRANSFER' }),
    );

    const book = await getLedger(db, a.treasurerId);

    expect(book.rows).toEqual([
      expect.objectContaining({ date: '2026-12-06', concept: 'Ofrenda culto dominical', fundName: 'Ofrendas', channel: 'CASH', income: 15_000_000n, expense: null, balance: 15_000_000n }),
      expect.objectContaining({ date: '2026-12-07', concept: 'Transferencia protemplo', fundName: 'Protemplo', channel: 'TRANSFER', income: 8_000_000n, expense: null, balance: 23_000_000n }),
    ]);
    expect(book.byFund).toEqual([
      { fundId: expect.any(String), name: 'Diezmo de diezmos', balance: 0n },
      { fundId: offerings.id, name: 'Ofrendas', balance: 15_000_000n },
      { fundId: building.id, name: 'Protemplo', balance: 8_000_000n },
    ]);
    expect(book.byChannel).toEqual([
      { channel: 'CASH', balance: 15_000_000n },
      { channel: 'TRANSFER', balance: 8_000_000n },
    ]);
  });

  it('keeps the amount written with thousands separators exact', async () => {
    await recordIncome(db, a.treasurerId, offering(offerings.id, { concept: 'Grande', amount: '999.999.999.999' }));
    await recordIncome(db, a.treasurerId, offering(offerings.id, { concept: 'Pequeña', amount: '1.234.567' }));

    expect(await storedAmounts(a.churchId)).toEqual([
      { concept: 'Grande', amount: '999999999999.00' },
      { concept: 'Pequeña', amount: '1234567.00' },
    ]);
    expect((await getLedger(db, a.treasurerId)).total).toBe(100_000_001_234_566_700n);
  });

  it('records the income in the audit log, in the same transaction', async () => {
    const entry = await recordIncome(db, a.treasurerId, offering(offerings.id));

    expect(await entryLog(a.churchId)).toEqual([
      {
        userId: a.treasurerId,
        action: 'entry.created',
        entity: 'Entry',
        entityId: entry.id,
        before: null,
        after: {
          type: 'INCOME',
          date: '2026-12-06',
          concept: 'Ofrenda culto dominical',
          amount: '150000.00',
          fundId: offerings.id,
          channel: 'CASH',
        },
      },
    ]);
  });

  it('rejects an invalid income without saving it or logging it', async () => {
    const attempt = recordIncome(db, a.treasurerId, offering(offerings.id, { amount: '150,5', concept: '' }));

    await expect(attempt).rejects.toMatchObject({
      errors: ['Falta el concepto.', 'El monto debe ser en pesos enteros, como 150.000.'],
    });
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
    expect(await entryLog(a.churchId)).toEqual([]);
  });

  it('does not let a pastor record, though the pastor reads the ledger', async () => {
    await recordIncome(db, a.treasurerId, offering(offerings.id));

    await expect(recordIncome(db, a.pastorId, offering(offerings.id))).rejects.toThrow(NotAllowedError);

    expect((await getLedger(db, a.pastorId)).rows).toHaveLength(1);
    expect(await entryLog(a.churchId)).toHaveLength(1);
  });

  it('does not let a user without a church record or read', async () => {
    await expect(recordIncome(db, 'usuario-sin-iglesia', offering(offerings.id))).rejects.toThrow(NotAllowedError);
    await expect(getLedger(db, 'usuario-sin-iglesia')).rejects.toThrow(NotAllowedError);
  });
});

describe('a fund with entries', () => {
  it('is not deleted, only deactivated, and keeps its money in the ledger', async () => {
    await recordIncome(db, a.treasurerId, offering(building.id));

    await expect(deleteFund(db, a.treasurerId, building.id)).rejects.toMatchObject({
      errors: ['El fondo «Protemplo» tiene movimientos: no se puede borrar, solo desactivar.'],
    });
    await setFundActive(db, a.treasurerId, building.id, false);

    expect((await getLedger(db, a.treasurerId)).byFund).toContainEqual({
      fundId: building.id,
      name: 'Protemplo',
      balance: 15_000_000n,
    });
  });

  it('cannot be deleted in the database either (ON DELETE RESTRICT)', async () => {
    await recordIncome(db, a.treasurerId, offering(building.id));

    const remove = asApp({ churchId: a.churchId }, (client) => client.query('DELETE FROM funds WHERE id = $1', [building.id]));

    await expect(remove).rejects.toThrow(/foreign key/);
  });

  it('a fund without entries is still deleted', async () => {
    await recordIncome(db, a.treasurerId, offering(offerings.id));

    await deleteFund(db, a.treasurerId, building.id);

    expect((await listFunds(db, a.treasurerId)).map((fund) => fund.name)).toEqual(['Diezmo de diezmos', 'Ofrendas']);
  });
});

describe('the entries table', () => {
  it('refuses an amount of zero or less, whatever the app sends', async () => {
    const insert = asApp({ churchId: a.churchId }, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, channel, recorded_by)
         VALUES ($1, $2, 'INCOME', '2026-12-06', 'Cero', 0, $3, 'CASH', $4)`,
        [randomUUID(), a.churchId, offerings.id, a.treasurerId],
      ),
    );

    await expect(insert).rejects.toThrow(/check constraint/);
  });
});

describe('with two churches', () => {
  let b: Church;
  let fundOfB: { id: string };

  beforeEach(async () => {
    b = await makeChurch(db, 'Iglesia B');
    fundOfB = await createFund(db, b.treasurerId, { name: 'Ofrendas' });
    await recordIncome(db, b.treasurerId, offering(fundOfB.id, { concept: 'Ofrenda de B', amount: '70.000' }));
  });

  it('each church sees only its own entries and balances', async () => {
    await recordIncome(db, a.treasurerId, offering(offerings.id, { concept: 'Ofrenda de A' }));

    const ofA = await getLedger(db, a.treasurerId);
    const ofB = await getLedger(db, b.pastorId);

    expect(ofA.rows.map((row) => row.concept)).toEqual(['Ofrenda de A']);
    expect(ofA.total).toBe(15_000_000n);
    expect(ofB.rows.map((row) => row.concept)).toEqual(['Ofrenda de B']);
    expect(ofB.byChannel).toEqual([
      { channel: 'CASH', balance: 7_000_000n },
      { channel: 'TRANSFER', balance: 0n },
    ]);
  });

  it('a treasurer cannot record into a fund of another church, even with its id', async () => {
    await expect(recordIncome(db, a.treasurerId, offering(fundOfB.id))).rejects.toMatchObject({
      errors: ['El fondo no existe.'],
    });

    expect((await getLedger(db, b.treasurerId)).total).toBe(7_000_000n);
    expect(await entryLog(a.churchId)).toEqual([]);
  });

  it('the database refuses an entry of one church pointing to a fund of another', async () => {
    const insert = asApp({ churchId: a.churchId }, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, channel, recorded_by)
         VALUES ($1, $2, 'INCOME', '2026-12-06', 'Cruzado', 1000, $3, 'CASH', $4)`,
        [randomUUID(), a.churchId, fundOfB.id, a.treasurerId],
      ),
    );

    await expect(insert).rejects.toThrow(/foreign key/);
  });

  it('cannot insert entries for the other church', async () => {
    const insert = asApp({ churchId: a.churchId }, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, channel, recorded_by)
         VALUES ($1, $2, 'INCOME', '2026-12-06', 'Intruso', 1000, $3, 'CASH', $4)`,
        [randomUUID(), b.churchId, fundOfB.id, a.treasurerId],
      ),
    );

    await expect(insert).rejects.toThrow(/row-level security/);
  });
});
