import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  createFund,
  createMember,
  createMinistry,
  deleteEntry,
  editEntry,
  getEntry,
  getLedger,
  listFunds,
  NotAllowedError,
  recordExpense,
  recordFundTransfer,
  recordIncome,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let offerings: { id: string };
let tithes: { id: string };
let building: { id: string };
let infantil: { id: string };

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  const funds = await listFunds(db, a.treasurerId);
  offerings = funds.find((fund) => fund.kind === 'GENERAL')!;
  tithes = funds.find((fund) => fund.kind === 'GENERAL')!;
  building = await createFund(db, a.treasurerId, { name: 'Protemplo' });
  infantil = await createMinistry(db, a.treasurerId, { name: 'Infantil' });
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const entryLog = async (churchId: string) => (await auditLog(churchId)).filter((entry) => entry.entity === 'Entry');

const incomeInput = (fundId: string, extra: Record<string, unknown> = {}) => ({
  date: '2026-12-06',
  concept: 'Ofrenda culto dominical',
  amount: '500.000',
  fundId,
  // In the fund General, an offering unless the test says otherwise.
  ...(fundId === offerings.id && { incomeClass: 'OFFERING' }),
  accountId: a.cashId,
  ...extra,
});

const form = (fundId: string, extra: Record<string, unknown> = {}) => ({
  ...incomeInput(fundId),
  memberId: '',
  ministryId: '',
  lineItemId: '',
  relatedParty: false,
  ...extra,
});

describe('editEntry', () => {
  it('corrects a pending income: the ledger and the balances follow, and the audit log keeps before and after', async () => {
    const entry = await recordIncome(db, a.treasurerId, incomeInput(offerings.id));

    await editEntry(db, a.treasurerId, entry.id, form(building.id, { amount: '350.000', accountId: a.nequiId, concept: 'Ofrenda corregida' }));

    const book = await getLedger(db, a.treasurerId);
    expect(book.rows).toEqual([
      expect.objectContaining({ id: entry.id, concept: 'Ofrenda corregida', fundName: 'Protemplo', accountName: 'Nequi del tesorero', income: 35_000_000n }),
    ]);
    expect(book.total).toBe(35_000_000n);
    expect(book.byAccount.map((item) => [item.name, item.balance])).toEqual([
      ['Efectivo', 0n],
      ['Nequi del tesorero', 35_000_000n],
    ]);
    const log = await entryLog(a.churchId);
    expect(log).toHaveLength(2);
    expect(log[1]).toMatchObject({
      userId: a.treasurerId,
      action: 'entry.updated',
      entityId: entry.id,
      before: { type: 'INCOME', amount: '500000.00', fundId: offerings.id, accountId: a.cashId, concept: 'Ofrenda culto dominical' },
      after: { type: 'INCOME', amount: '350000.00', fundId: building.id, accountId: a.nequiId, concept: 'Ofrenda corregida' },
    });
  });

  it('corrects a pending expense with its ministry and the related-party mark', async () => {
    const entry = await recordExpense(db, a.treasurerId, {
      ...incomeInput(building.id, { concept: 'Resmas', amount: '40.000' }),
      ministryId: infantil.id,
      lineItemId: '',
      relatedParty: false,
    });

    await editEntry(db, a.treasurerId, entry.id, form(building.id, { concept: 'Resmas', amount: '45.000', ministryId: infantil.id, relatedParty: true }));

    const book = await getLedger(db, a.treasurerId);
    expect(book.rows).toEqual([expect.objectContaining({ expense: 4_500_000n, relatedParty: true, ministryName: 'Infantil' })]);
    expect(book.relatedParty.total).toBe(4_500_000n);
    expect((await entryLog(a.churchId))[1]).toMatchObject({
      action: 'entry.updated',
      before: { amount: '40000.00', relatedParty: false },
      after: { amount: '45000.00', relatedParty: true },
    });
  });

  it('keeps the member of a tithe by id only in the audit log', async () => {
    const family = await createMember(db, a.treasurerId, { name: 'Rincón Ortega', type: 'FAMILY' });
    const other = await createMember(db, a.treasurerId, { name: 'Galvis Mora', type: 'FAMILY' });
    const entry = await recordIncome(db, a.treasurerId, incomeInput(tithes.id, { concept: 'Diezmo', incomeClass: 'TITHE', memberId: family.id }));

    await editEntry(db, a.treasurerId, entry.id, form(tithes.id, { concept: 'Diezmo', incomeClass: 'TITHE', memberId: other.id }));

    const [, updated] = await entryLog(a.churchId);
    expect(updated).toMatchObject({ before: { memberId: family.id }, after: { memberId: other.id } });
    expect(JSON.stringify(updated)).not.toContain('Rincón');
  });

  it('rejects an invalid edit without changing the entry or logging it', async () => {
    // A regular fund fills no default concept (an offering would).
    const regular = building;
    const entry = await recordIncome(db, a.treasurerId, incomeInput(offerings.id));

    await expect(editEntry(db, a.treasurerId, entry.id, form(regular.id, { amount: '1,5', concept: '' }))).rejects.toMatchObject({
      errors: ['Falta el concepto.', 'El monto debe ser en pesos enteros, como 150.000.'],
    });

    expect((await getLedger(db, a.treasurerId)).rows[0]).toMatchObject({ concept: 'Ofrenda culto dominical', income: 50_000_000n });
    expect(await entryLog(a.churchId)).toHaveLength(1);
  });

  it('says the entry does not exist when the id is not in the church', async () => {
    await expect(editEntry(db, a.treasurerId, '8f2d3c9e-0000-4000-8000-000000000000', form(offerings.id))).rejects.toMatchObject({
      errors: ['El movimiento no existe.'],
    });
  });

  it('does not let a pastor edit', async () => {
    const entry = await recordIncome(db, a.treasurerId, incomeInput(offerings.id));

    await expect(editEntry(db, a.pastorId, entry.id, form(offerings.id, { amount: '1.000' }))).rejects.toThrow(NotAllowedError);

    expect((await getLedger(db, a.pastorId)).rows[0]).toMatchObject({ income: 50_000_000n });
  });

  it('does not let the treasurer of another church touch it, even with its id', async () => {
    const entry = await recordIncome(db, a.treasurerId, incomeInput(offerings.id));
    const fundOfB = (await listFunds(db, b.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;

    await expect(editEntry(db, b.treasurerId, entry.id, form(fundOfB.id, { amount: '1.000' }))).rejects.toMatchObject({
      errors: ['El movimiento no existe.'],
    });

    expect((await getLedger(db, a.treasurerId)).rows[0]).toMatchObject({ income: 50_000_000n });
    expect(await entryLog(b.churchId)).toEqual([]);
  });
});

describe('deleteEntry', () => {
  it('deletes a pending entry: the ledger and the balances follow, and the audit log keeps what it was', async () => {
    const keep = await recordIncome(db, a.treasurerId, incomeInput(offerings.id, { concept: 'Se queda', amount: '100.000' }));
    const entry = await recordIncome(db, a.treasurerId, incomeInput(building.id, { concept: 'Se borra', amount: '250.000' }));

    await deleteEntry(db, a.treasurerId, entry.id);

    const book = await getLedger(db, a.treasurerId);
    expect(book.rows.map((row) => row.id)).toEqual([keep.id]);
    expect(book.total).toBe(10_000_000n);
    const log = await entryLog(a.churchId);
    expect(log[2]).toMatchObject({
      userId: a.treasurerId,
      action: 'entry.deleted',
      entityId: entry.id,
      before: { type: 'INCOME', concept: 'Se borra', amount: '250000.00', fundId: building.id },
      after: null,
    });
  });

  it('says the entry does not exist if it was already deleted, and logs nothing more', async () => {
    const entry = await recordIncome(db, a.treasurerId, incomeInput(offerings.id));
    await deleteEntry(db, a.treasurerId, entry.id);

    await expect(deleteEntry(db, a.treasurerId, entry.id)).rejects.toMatchObject({ errors: ['El movimiento no existe.'] });
    expect(await entryLog(a.churchId)).toHaveLength(2);
  });

  it('does not let a pastor delete', async () => {
    const entry = await recordIncome(db, a.treasurerId, incomeInput(offerings.id));

    await expect(deleteEntry(db, a.pastorId, entry.id)).rejects.toThrow(NotAllowedError);

    expect((await getLedger(db, a.pastorId)).rows).toHaveLength(1);
  });

  it('does not let the treasurer of another church delete it, even with its id', async () => {
    const entry = await recordIncome(db, a.treasurerId, incomeInput(offerings.id));

    await expect(deleteEntry(db, b.treasurerId, entry.id)).rejects.toMatchObject({ errors: ['El movimiento no existe.'] });

    expect((await getLedger(db, a.treasurerId)).rows).toHaveLength(1);
    const stored = await asApp({ churchId: a.churchId }, async (client) => (await client.query('SELECT id FROM entries')).rows);
    expect(stored).toHaveLength(1);
  });
});

describe('getEntry', () => {
  it('reads one entry of the church to fill the edit form', async () => {
    const entry = await recordIncome(db, a.treasurerId, incomeInput(offerings.id));

    expect(await getEntry(db, a.treasurerId, entry.id)).toMatchObject({ id: entry.id, concept: 'Ofrenda culto dominical', amount: 50_000_000n, date: '2026-12-06' });
  });

  it('does not find an entry of another church or one that is not a uuid', async () => {
    const entry = await recordIncome(db, a.treasurerId, incomeInput(offerings.id));

    expect(await getEntry(db, b.treasurerId, entry.id)).toBeNull();
    expect(await getEntry(db, a.treasurerId, 'no-es-un-id')).toBeNull();
  });
});

describe('a transfer', () => {
  const transfer = () =>
    recordFundTransfer(db, a.treasurerId, {
      date: '2026-12-06',
      concept: 'A protemplo',
      amount: '100.000',
      fromFundId: offerings.id,
      toFundId: building.id,
      accountId: a.cashId,
    });

  it('is deleted like any pending entry: both funds go back and the audit log keeps it', async () => {
    await recordIncome(db, a.treasurerId, incomeInput(offerings.id));
    const moved = await transfer();

    await deleteEntry(db, a.treasurerId, moved.id);

    const book = await getLedger(db, a.treasurerId);
    expect(book.byFund.find((fund) => fund.fundId === building.id)?.balance).toBe(0n);
    expect(book.byFund.find((fund) => fund.fundId === offerings.id)?.balance).toBe(50_000_000n);
    expect((await entryLog(a.churchId)).at(-1)).toMatchObject({ action: 'entry.deleted', entityId: moved.id, before: { type: 'FUND_TRANSFER', toFundId: building.id } });
  });

  it('is not edited: it is deleted and recorded again', async () => {
    const moved = await transfer();

    await expect(editEntry(db, a.treasurerId, moved.id, form(offerings.id, { amount: '5.000' }))).rejects.toMatchObject({
      errors: ['Un traslado no se edita: bórrelo y regístrelo de nuevo.'],
    });
  });
});
