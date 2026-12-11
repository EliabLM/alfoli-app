import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { oldEntry } from '@/test/old-entries';
import { createDb } from './db';
import {
  createFund,
  createMember,
  deleteFund,
  deleteLineItem,
  listLineItems,
  getFundLedger,
  getLedger,
  listFunds,
  NotAllowedError,
  recordIncome,
  setFundActive,
  setMemberActive,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let general: { id: string };
let building: { id: string };

/** The fund General every church starts with is found by kind, as the rules do. */
async function generalOf(userId: string) {
  return (await listFunds(db, userId)).find((fund) => fund.kind === 'GENERAL')!;
}

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  general = await generalOf(a.treasurerId);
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

/** An offering of the fund General. */
const offering = (fundId: string, extra: Partial<Parameters<typeof recordIncome>[2]> = {}) => ({
  date: '2026-12-06',
  concept: 'Ofrenda culto dominical',
  amount: '150.000',
  fundId,
  incomeClass: 'OFFERING' as const,
  accountId: a.cashId,
  ...extra,
});

describe('recordIncome', () => {
  it('records a cash offering and a transfer, and the ledger shows them with their balances', async () => {
    await recordIncome(db, a.treasurerId, offering(general.id));
    await recordIncome(
      db,
      a.treasurerId,
      offering(general.id, { date: '2026-12-07', concept: 'Transferencia ofrenda', amount: '80.000', accountId: a.nequiId }),
    );
    // An old income of a set-aside fund is not in the book of the General (issue 173).
    await oldEntry(a, { type: 'INCOME', date: '2026-12-05', concept: 'Protemplo de antes', amount: '40000.00', fundId: building.id, accountId: a.nequiId });

    const book = await getLedger(db, a.treasurerId);

    expect(book.rows).toEqual([
      expect.objectContaining({ date: '2026-12-06', concept: 'Ofrenda culto dominical', fundName: 'General', accountName: 'Efectivo', income: 15_000_000n, expense: null, balance: 15_000_000n }),
      expect.objectContaining({ date: '2026-12-07', concept: 'Transferencia ofrenda', fundName: 'General', accountName: 'Nequi del tesorero', income: 8_000_000n, expense: null, balance: 23_000_000n }),
    ]);
    expect(book.byAccount).toEqual([
      { accountId: a.cashId, name: 'Efectivo', active: true, balance: 15_000_000n },
      { accountId: a.nequiId, name: 'Nequi del tesorero', active: true, balance: 8_000_000n },
    ]);
    expect(book.total).toBe(23_000_000n);
  });

  it('keeps the amount written with thousands separators exact', async () => {
    await recordIncome(db, a.treasurerId, offering(general.id, { concept: 'Grande', amount: '999.999.999.999' }));
    await recordIncome(db, a.treasurerId, offering(general.id, { concept: 'Pequeña', amount: '1.234.567' }));

    expect(await storedAmounts(a.churchId)).toEqual([
      { concept: 'Grande', amount: '999999999999.00' },
      { concept: 'Pequeña', amount: '1234567.00' },
    ]);
    expect((await getLedger(db, a.treasurerId)).total).toBe(100_000_123_456_600n);
  });

  it('records the income in the audit log, in the same transaction', async () => {
    const entry = await recordIncome(db, a.treasurerId, offering(general.id));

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
          fundId: general.id,
          incomeClass: 'OFFERING',
          accountId: a.cashId,
          memberId: null,
        },
      },
    ]);
  });

  it('rejects an invalid income without saving it or logging it', async () => {
    const attempt = recordIncome(db, a.treasurerId, offering(general.id, { amount: '150,5', date: '' }));

    await expect(attempt).rejects.toMatchObject({
      errors: ['La fecha no es válida.', 'El monto debe ser en pesos enteros, como 150.000.'],
    });
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
    expect(await entryLog(a.churchId)).toEqual([]);
  });

  it('does not let a pastor record, though the pastor reads the ledger', async () => {
    await recordIncome(db, a.treasurerId, offering(general.id));

    await expect(recordIncome(db, a.pastorId, offering(general.id))).rejects.toThrow(NotAllowedError);

    expect((await getLedger(db, a.pastorId)).rows).toHaveLength(1);
    expect(await entryLog(a.churchId)).toHaveLength(1);
  });

  it('does not let a user without a church record or read', async () => {
    await expect(recordIncome(db, 'usuario-sin-iglesia', offering(general.id))).rejects.toThrow(NotAllowedError);
    await expect(getLedger(db, 'usuario-sin-iglesia')).rejects.toThrow(NotAllowedError);
  });
});

describe('a tithe with its member (stories 23 and 24)', () => {
  let rincon: { id: string };

  beforeEach(async () => {
    rincon = await createMember(db, a.treasurerId, { name: 'Rincón Ortega', type: 'FAMILY' });
  });

  const tithe = (extra: Partial<Parameters<typeof recordIncome>[2]> = {}) =>
    offering(general.id, { concept: '', incomeClass: 'TITHE', accountId: a.nequiId, memberId: rincon.id, ...extra });

  it('records a tithe with the member who gave it, and the ledger shows the member to the treasurer and the pastors', async () => {
    const entry = await recordIncome(db, a.treasurerId, tithe());

    expect(entry).toMatchObject({ concept: 'Diezmo', memberId: rincon.id });
    for (const reader of [a.treasurerId, a.pastorId]) {
      expect((await getLedger(db, reader)).rows).toEqual([
        expect.objectContaining({ concept: 'Diezmo', fundName: 'General', memberId: rincon.id, memberName: 'Rincón Ortega', income: 15_000_000n }),
      ]);
    }
  });

  it('records an envelope offering without a member', async () => {
    await recordIncome(db, a.treasurerId, offering(general.id, { concept: '' }));

    expect((await getLedger(db, a.treasurerId)).rows).toEqual([
      expect.objectContaining({ concept: 'Ofrenda', memberId: null, memberName: null }),
    ]);
  });

  it('logs the member by id only: no name goes into the append-only log', async () => {
    const entry = await recordIncome(db, a.treasurerId, tithe());

    const log = await entryLog(a.churchId);
    expect(log).toEqual([
      expect.objectContaining({
        action: 'entry.created',
        entityId: entry.id,
        after: { type: 'INCOME', date: '2026-12-06', concept: 'Diezmo', amount: '150000.00', fundId: general.id, incomeClass: 'TITHE', accountId: a.nequiId, memberId: rincon.id },
      }),
    ]);
    expect(JSON.stringify(await auditLog(a.churchId))).not.toContain('Rincón');
  });

  it('rejects a tithe without a member, a member on an offering and a deactivated member, saving and logging nothing', async () => {
    await setMemberActive(db, a.treasurerId, rincon.id, false);

    await expect(recordIncome(db, a.treasurerId, tithe({ memberId: '' }))).rejects.toMatchObject({
      errors: ['Elija el miembro o marque Anónimo.'],
    });
    await expect(recordIncome(db, a.treasurerId, offering(general.id, { memberId: rincon.id }))).rejects.toMatchObject({
      errors: ['La ofrenda no se identifica con un miembro: déjela sin miembro.'],
    });
    await expect(recordIncome(db, a.treasurerId, tithe())).rejects.toMatchObject({
      errors: ['El miembro «Rincón Ortega» está inactivo: actívelo o elija otro.'],
    });

    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
    expect(await entryLog(a.churchId)).toEqual([]);
  });

  it('keeps the member on the tithes already given when the member is deactivated', async () => {
    await recordIncome(db, a.treasurerId, tithe());

    await setMemberActive(db, a.treasurerId, rincon.id, false);

    expect((await getLedger(db, a.pastorId)).rows[0]).toMatchObject({ memberName: 'Rincón Ortega' });
  });

  it('does not let a pastor record a tithe', async () => {
    await expect(recordIncome(db, a.pastorId, tithe())).rejects.toThrow(NotAllowedError);
  });

  describe('with two churches', () => {
    let b: Church;
    let memberOfB: { id: string };
    let tithesOfB: { id: string };

    beforeEach(async () => {
      b = await makeChurch(db, 'Iglesia B');
      memberOfB = await createMember(db, b.treasurerId, { name: 'Galvis Mora', type: 'FAMILY' });
      tithesOfB = await generalOf(b.treasurerId);
      await recordIncome(db, b.treasurerId, offering(tithesOfB.id, { concept: '', incomeClass: 'TITHE', memberId: memberOfB.id, accountId: b.cashId }));
    });

    it('a treasurer cannot record a tithe under a member of another church, even with its id', async () => {
      await expect(recordIncome(db, a.treasurerId, tithe({ memberId: memberOfB.id }))).rejects.toMatchObject({
        errors: ['El miembro no existe.'],
      });
      expect(await entryLog(a.churchId)).toEqual([]);
    });

    it('each church sees the members of its own tithes only', async () => {
      await recordIncome(db, a.treasurerId, tithe());

      expect((await getLedger(db, a.pastorId)).rows.map((row) => row.memberName)).toEqual(['Rincón Ortega']);
      expect((await getLedger(db, b.pastorId)).rows.map((row) => row.memberName)).toEqual(['Galvis Mora']);
    });

    it('the database refuses an entry of one church pointing to a member of another', async () => {
      const insert = asApp({ churchId: a.churchId }, (client) =>
        client.query(
          `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, income_class, account_id, member_id, recorded_by)
           VALUES ($1, $2, 'INCOME', '2026-12-06', 'Cruzado', 1000, $3, 'TITHE', (SELECT id FROM money_accounts WHERE kind = 'CASH'), $4, $5)`,
          [randomUUID(), a.churchId, general.id, memberOfB.id, a.treasurerId],
        ),
      );

      await expect(insert).rejects.toThrow(/foreign key/);
    });
  });
});

describe('a fund with entries', () => {
  const oldIncome = () =>
    oldEntry(a, { type: 'INCOME', date: '2026-12-06', concept: 'Protemplo de antes', amount: '150000.00', fundId: building.id, accountId: a.cashId });

  it('is not deleted, nor deactivated while it holds money, and keeps it in its own book', async () => {
    await oldIncome();

    await expect(deleteFund(db, a.treasurerId, building.id)).rejects.toMatchObject({
      errors: ['El fondo «Protemplo» tiene movimientos: no se puede borrar, solo desactivar.'],
    });
    await expect(setFundActive(db, a.treasurerId, building.id, false)).rejects.toMatchObject({
      errors: ['No se puede desactivar: el fondo tiene $150.000. Cuando sus salidas lo dejen en $0, podrá desactivarlo.'],
    });

    expect(await getFundLedger(db, a.treasurerId, building.id)).toMatchObject({ balance: 15_000_000n });
  });

  it('cannot be deleted in the database either (ON DELETE RESTRICT)', async () => {
    await oldIncome();

    const remove = asApp({ churchId: a.churchId }, (client) => client.query('DELETE FROM funds WHERE id = $1', [building.id]));

    await expect(remove).rejects.toThrow(/foreign key/);
  });

  it('a fund without entries is still deleted', async () => {
    await recordIncome(db, a.treasurerId, offering(general.id));
    await deleteLineItem(db, a.treasurerId, (await listLineItems(db, a.treasurerId)).find((item) => item.toFundId === building.id)!.id);

    await deleteFund(db, a.treasurerId, building.id);

    expect((await listFunds(db, a.treasurerId)).map((fund) => fund.name)).toEqual(['Diezmo de diezmos', 'General']);
  });
});

describe('the entries table', () => {
  it('refuses an amount of zero or less, whatever the app sends', async () => {
    const insert = asApp({ churchId: a.churchId }, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, income_class, account_id, recorded_by)
         VALUES ($1, $2, 'INCOME', '2026-12-06', 'Cero', 0, $3, 'OFFERING', (SELECT id FROM money_accounts WHERE kind = 'CASH'), $4)`,
        [randomUUID(), a.churchId, general.id, a.treasurerId],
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
    fundOfB = await generalOf(b.treasurerId);
    await recordIncome(db, b.treasurerId, offering(fundOfB.id, { concept: 'Ofrenda de B', amount: '70.000', accountId: b.cashId }));
  });

  it('each church sees only its own entries and balances', async () => {
    await recordIncome(db, a.treasurerId, offering(general.id, { concept: 'Ofrenda de A' }));

    const ofA = await getLedger(db, a.treasurerId);
    const ofB = await getLedger(db, b.pastorId);

    expect(ofA.rows.map((row) => row.concept)).toEqual(['Ofrenda de A']);
    expect(ofA.total).toBe(15_000_000n);
    expect(ofB.rows.map((row) => row.concept)).toEqual(['Ofrenda de B']);
    expect(ofB.byAccount.map((item) => [item.accountId, item.balance])).toEqual([
      [b.cashId, 7_000_000n],
      [b.nequiId, 0n],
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
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, account_id, recorded_by)
         VALUES ($1, $2, 'INCOME', '2026-12-06', 'Cruzado', 1000, $3, (SELECT id FROM money_accounts WHERE kind = 'CASH'), $4)`,
        [randomUUID(), a.churchId, fundOfB.id, a.treasurerId],
      ),
    );

    await expect(insert).rejects.toThrow(/foreign key/);
  });

  it('cannot insert entries for the other church', async () => {
    const insert = asApp({ churchId: a.churchId }, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, account_id, recorded_by)
         VALUES ($1, $2, 'INCOME', '2026-12-06', 'Intruso', 1000, $3, (SELECT id FROM money_accounts WHERE kind = 'CASH'), $4)`,
        [randomUUID(), b.churchId, fundOfB.id, a.treasurerId],
      ),
    );

    await expect(insert).rejects.toThrow(/row-level security/);
  });
});
