import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { addAccount, auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  correctLooseCash,
  createMember,
  deleteLooseCash,
  editEntry,
  getLedger,
  getReconciliations,
  listFunds,
  openReconciliation,
  recordCountTransfer,
  recordEnvelope,
  recordIncome,
  recordLooseCash,
  TreasuryError,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let meeting: { id: string };
let memberId: string;
let general: string;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  const funds = await listFunds(db, a.treasurerId);
  general = funds.find((fund) => fund.kind === 'GENERAL')!.id;
  memberId = (await createMember(db, a.treasurerId, { name: 'Familia Ríos Prueba', type: 'FAMILY' })).id;
  meeting = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const envelope = (amount = '120.000') => recordEnvelope(db, a.treasurerId, { reconciliationId: meeting.id, memberId, amount });
const looseCash = (amount: string, concept = '') => recordLooseCash(db, a.treasurerId, { reconciliationId: meeting.id, amount, concept });
const correct = (entryId: string, amount: string, concept = '') =>
  correctLooseCash(db, a.treasurerId, { reconciliationId: meeting.id, entryId, amount, concept });
const remove = (entryId: string, userId = a.treasurerId, reconciliationId = meeting.id) =>
  deleteLooseCash(db, userId, { reconciliationId, entryId });
const sheet = async () => (await getReconciliations(db, a.treasurerId)).open!.count;
const entryLog = async () => (await auditLog(a.churchId)).filter((entry) => entry.entity === 'Entry');
const close = () => closeReconciliation(db, a.treasurerId, { reconciliationId: meeting.id, attendeeIds: [a.treasurerId] });

describe('recordEnvelope', () => {
  it('records a pending cash tithe with its member and writes the audit log', async () => {
    const saved = await envelope();

    expect(saved).toMatchObject({ date: '2026-11-30', fundId: general, incomeClass: 'TITHE', accountId: a.cashId, memberId, reconciliationId: null });
    expect((await sheet()).envelopes).toMatchObject({ total: 12_000_000n, lines: [{ id: saved.id, memberName: 'Familia Ríos Prueba' }] });
    expect(await entryLog()).toEqual([
      expect.objectContaining({ action: 'entry.created', entityId: saved.id, after: expect.objectContaining({ amount: '120000.00', memberId }) }),
    ]);
  });

  it('does not count into a closed reconciliation or into that of another church', async () => {
    const other = await openReconciliation(db, b.treasurerId, new Date('2026-12-06T20:00:00Z'));
    await expect(recordEnvelope(db, a.treasurerId, { reconciliationId: other.id, memberId, amount: '1.000' })).rejects.toThrow(
      'No hay una conciliación abierta.',
    );
    await close();
    await expect(envelope()).rejects.toThrow('La conciliación ya está cerrada');
    expect(await entryLog()).toEqual([]);
  });

  it('does not take the member of another church', async () => {
    const other = (await createMember(db, b.treasurerId, { name: 'Persona Ajena', type: 'PERSON' })).id;

    await expect(recordEnvelope(db, a.treasurerId, { reconciliationId: meeting.id, memberId: other, amount: '1.000' })).rejects.toBeInstanceOf(
      TreasuryError,
    );
  });
});

describe('recordLooseCash', () => {
  it('records two cash offerings in the same meeting, each with its concept and in the audit log', async () => {
    const first = await looseCash('300.000');
    const second = await looseCash('50.000', 'Ofrenda Ferretería de Prueba');

    expect(second.id).not.toBe(first.id);
    for (const saved of [first, second]) {
      expect(saved).toMatchObject({ date: '2026-11-30', fundId: general, incomeClass: 'OFFERING', accountId: a.cashId, looseCashOfId: meeting.id });
    }
    expect((await sheet()).looseCash).toMatchObject({
      total: 35_000_000n,
      lines: [
        { id: first.id, concept: 'Ofrenda suelta' },
        { id: second.id, concept: 'Ofrenda Ferretería de Prueba' },
      ],
    });
    expect(await entryLog()).toEqual([
      expect.objectContaining({ action: 'entry.created', entityId: first.id }),
      expect.objectContaining({ action: 'entry.created', entityId: second.id }),
    ]);
  });

  it('keeps showing the loose cash saved before there was a list, first', async () => {
    // As the previous version saved it: the one marked entry of the meeting.
    await asApp({ churchId: a.churchId }, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, income_class, account_id, recorded_by, loose_cash_of_id, recorded_at)
         VALUES (gen_random_uuid(), $1, 'INCOME', '2026-11-30', 'Ofrenda suelta', 7000, $2, 'OFFERING', (SELECT id FROM money_accounts WHERE kind = 'CASH'), $3, $4, '2026-12-06T10:00:00Z')`,
        [a.churchId, general, a.treasurerId, meeting.id],
      ),
    );
    await looseCash('1.000', 'Ofrenda nueva');

    expect((await sheet()).looseCash.lines.map((line) => line.concept)).toEqual(['Ofrenda suelta', 'Ofrenda nueva']);
  });

  it('refuses a mark on a meeting of another church, even if the service is skipped', async () => {
    const other = await openReconciliation(db, b.treasurerId, new Date('2026-12-06T20:00:00Z'));
    const insert = asApp({ churchId: a.churchId }, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, income_class, account_id, recorded_by, loose_cash_of_id)
         VALUES (gen_random_uuid(), $1, 'INCOME', '2026-12-06', 'Otra', 1000, $2, 'OFFERING', (SELECT id FROM money_accounts WHERE kind = 'CASH'), $3, $4)`,
        [a.churchId, general, a.treasurerId, other.id],
      ),
    );

    await expect(insert).rejects.toThrow(/foreign key/);
    await expect(recordLooseCash(db, a.treasurerId, { reconciliationId: other.id, amount: '1.000', concept: '' })).rejects.toThrow(
      'No hay una conciliación abierta.',
    );
    expect(await entryLog()).toEqual([]);
  });
});

describe('correcting and deleting a cash offering', () => {
  it('corrects the amount and the concept of one, with how it was in the audit log', async () => {
    const first = await looseCash('300.000');
    const second = await looseCash('50.000');

    await correct(first.id, '350.000', 'Ofrenda especial');

    expect((await sheet()).looseCash).toMatchObject({
      total: 40_000_000n,
      lines: [
        { id: first.id, amount: 35_000_000n, concept: 'Ofrenda especial' },
        { id: second.id, amount: 5_000_000n },
      ],
    });
    expect((await entryLog()).at(-1)).toEqual(
      expect.objectContaining({
        action: 'entry.updated',
        entityId: first.id,
        before: expect.objectContaining({ amount: '300000.00', concept: 'Ofrenda suelta' }),
        after: expect.objectContaining({ amount: '350000.00', concept: 'Ofrenda especial' }),
      }),
    );
  });

  it('writes nothing when nothing changes', async () => {
    const first = await looseCash('300.000');
    await correct(first.id, '300.000');

    expect(await entryLog()).toHaveLength(1);
  });

  it('a deleted one leaves the list and the book', async () => {
    const first = await looseCash('300.000');
    const second = await looseCash('50.000');

    await remove(first.id);

    expect((await sheet()).looseCash).toMatchObject({ total: 5_000_000n, lines: [{ id: second.id }] });
    expect((await getLedger(db, a.treasurerId)).rows).toHaveLength(1);
    expect((await entryLog()).at(-1)).toEqual(
      expect.objectContaining({ action: 'entry.deleted', entityId: first.id, before: expect.objectContaining({ amount: '300000.00' }) }),
    );
  });

  it('deleting from the count only deletes cash offerings of the count', async () => {
    const tithe = await envelope();
    const fromBook = await recordIncome(db, a.treasurerId, {
      date: '2026-12-04',
      concept: 'Ofrenda del culto',
      amount: '20.000',
      fundId: general,
      incomeClass: 'OFFERING',
      accountId: a.cashId,
    });

    for (const entry of [tithe, fromBook]) {
      await expect(remove(entry.id)).rejects.toThrow('Esa ofrenda ya no está en el conteo.');
    }
    expect((await getLedger(db, a.treasurerId)).rows).toHaveLength(2);
  });

  it('another church cannot delete it, nor can it be deleted once closed', async () => {
    const first = await looseCash('300.000');
    const other = await openReconciliation(db, b.treasurerId, new Date('2026-12-06T20:00:00Z'));

    await expect(remove(first.id, b.treasurerId, other.id)).rejects.toThrow('Esa ofrenda ya no está en el conteo.');
    await close();
    await expect(remove(first.id)).rejects.toThrow('ya está cerrada');
    expect((await getLedger(db, a.treasurerId)).rows).toHaveLength(1);
  });

  it('deleting waits for whoever holds the reconciliation', async () => {
    const first = await looseCash('300.000');
    let deleted = false;
    let removal: Promise<void> | undefined;

    await asApp({ churchId: a.churchId }, async (client) => {
      await client.query('SELECT 1 FROM reconciliations WHERE id = $1 FOR UPDATE', [meeting.id]);
      removal = remove(first.id).then(() => {
        deleted = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(deleted).toBe(false);
    });

    await removal;
    expect(deleted).toBe(true);
  });

  it('leaves the list if it was turned into a tithe in the book, and is not corrected from the count', async () => {
    const first = await looseCash('300.000');
    await editEntry(db, a.treasurerId, first.id, {
      date: first.date,
      concept: first.concept,
      amount: '300.000',
      fundId: general,
      incomeClass: 'TITHE',
      accountId: a.cashId,
      memberId,
      ministryId: '',
      lineItemId: '',
      relatedParty: false,
    });

    expect((await sheet()).looseCash.lines).toEqual([]);
    await expect(correct(first.id, '1.000')).rejects.toThrow('Esa ofrenda ya no está en el conteo.');
  });

  it('another church cannot correct it', async () => {
    const first = await looseCash('300.000');
    const other = await openReconciliation(db, b.treasurerId, new Date('2026-12-06T20:00:00Z'));

    await expect(
      correctLooseCash(db, b.treasurerId, { reconciliationId: other.id, entryId: first.id, amount: '1.000', concept: '' }),
    ).rejects.toThrow('Esa ofrenda ya no está en el conteo.');
    expect((await sheet()).looseCash.total).toBe(30_000_000n);
  });
});

describe('closing after the count', () => {
  it('takes what was counted at the meeting and the transfers recorded before, which keep their total', async () => {
    await recordIncome(db, a.treasurerId, { date: '2026-12-02', concept: 'Diezmo', amount: '200.000', fundId: general, incomeClass: 'TITHE', accountId: a.nequiId, memberId });
    expect((await sheet()).transfers.total).toBe(20_000_000n);

    await envelope();
    await looseCash('350.000');
    expect((await sheet()).transfers.total).toBe(20_000_000n);
    await close();

    const { closed } = await getReconciliations(db, a.treasurerId);
    // The three counted and the transfer to the Diezmo de diezmos the closing records.
    expect(closed[0]).toMatchObject({ id: meeting.id, entryCount: 4 });
    expect((await getLedger(db, a.treasurerId)).rows.every((row) => row.reconciled)).toBe(true);
    await expect(looseCash('1.000')).rejects.toThrow('La conciliación ya está cerrada');
  });

  it('another church counts nothing of this one', async () => {
    await envelope();
    await looseCash('350.000');
    await openReconciliation(db, b.treasurerId, new Date('2026-12-06T20:00:00Z'));

    const { open } = await getReconciliations(db, b.treasurerId);

    expect(open!.count).toMatchObject({ envelopes: { total: 0n }, looseCash: { total: 0n, lines: [] } });
  });
});

describe('recordCountTransfer (spec 128, stories 18 to 24)', () => {
  const transfer = (input: { kind: string; memberId?: string; anonymous?: boolean; concept?: string; amount: string; accountId?: string }) =>
    recordCountTransfer(db, a.treasurerId, { reconciliationId: meeting.id, memberId: '', concept: '', accountId: a.nequiId, ...input });
  const asEdit = (entry: { date: string; concept: string; fundId: string; incomeClass?: string | null }, accountId: string) => ({
    date: entry.date,
    concept: entry.concept,
    amount: '90.000',
    fundId: entry.fundId,
    incomeClass: entry.incomeClass ?? '',
    accountId,
    memberId: '',
    ministryId: '',
    lineItemId: '',
    relatedParty: false,
  });

  it('records a tithe with its member, an anonymous one and an offering as pending transfers of the fortnight', async () => {
    const tithe = await transfer({ kind: 'TITHE', memberId, amount: '200.000' });
    const anonymous = await transfer({ kind: 'TITHE', anonymous: true, amount: '80.000' });
    const offering = await transfer({ kind: 'OFFERING', amount: '95.000' });

    for (const saved of [tithe, anonymous, offering]) {
      expect(saved).toMatchObject({ date: '2026-11-30', accountId: a.nequiId, countedTransferOfId: meeting.id, reconciliationId: null });
    }
    expect((await sheet()).transfers).toMatchObject({
      tithes: 28_000_000n,
      offerings: 9_500_000n,
      lines: [
        { id: offering.id, concept: 'Ofrenda', fromCount: true },
        { id: anonymous.id, anonymous: true, fromCount: true },
        { id: tithe.id, memberName: 'Familia Ríos Prueba', fromCount: true },
      ],
    });
    expect(await entryLog()).toEqual([
      expect.objectContaining({ action: 'entry.created', entityId: tithe.id, after: expect.objectContaining({ memberId, accountId: a.nequiId }) }),
      expect.objectContaining({ action: 'entry.created', entityId: anonymous.id }),
      expect.objectContaining({ action: 'entry.created', entityId: offering.id }),
    ]);
  });

  it('leaves each one in the account it came into, and adds them up by account', async () => {
    const pastorNequi = await addAccount(a, 'Nequi del pastor');
    const toPastor = await transfer({ kind: 'TITHE', memberId, amount: '200.000', accountId: pastorNequi });
    const toTreasurer = await transfer({ kind: 'OFFERING', amount: '95.000' });

    expect(toPastor).toMatchObject({ accountId: pastorNequi });
    expect(toTreasurer).toMatchObject({ accountId: a.nequiId });
    expect((await sheet()).transfers.lines).toMatchObject([{ accountName: 'Nequi del tesorero' }, { accountName: 'Nequi del pastor' }]);
    expect((await sheet()).transfers.byAccount).toEqual([
      { accountId: a.nequiId, name: 'Nequi del tesorero', total: 9_500_000n },
      { accountId: pastorNequi, name: 'Nequi del pastor', total: 20_000_000n },
    ]);
    expect((await getReconciliations(db, a.treasurerId)).open!.accounts).toMatchObject([
      { id: a.cashId, name: 'Efectivo', kind: 'CASH', balance: 0n },
      { id: a.nequiId, name: 'Nequi del tesorero', balance: 9_500_000n },
      { id: pastorNequi, name: 'Nequi del pastor', balance: 20_000_000n },
    ]);
  });

  it('takes no account of another church, nor Efectivo, nor a deactivated one', async () => {
    const off = await addAccount(a, 'Cuenta vieja', false);

    for (const accountId of [b.nequiId, a.cashId, off, '']) {
      await expect(transfer({ kind: 'OFFERING', amount: '1.000', accountId })).rejects.toThrow('Elija la cuenta a la que llegó.');
    }
    expect(await entryLog()).toEqual([]);
  });

  it('keeps its origin when corrected, and loses it if it stops being a transfer', async () => {
    const offering = await transfer({ kind: 'OFFERING', amount: '95.000' });

    await editEntry(db, a.treasurerId, offering.id, asEdit(offering, a.nequiId));
    expect((await sheet()).transfers.lines).toMatchObject([{ id: offering.id, amount: 9_000_000n, fromCount: true }]);

    const moved = await editEntry(db, a.treasurerId, offering.id, asEdit(offering, a.cashId));
    expect(moved.countedTransferOfId).toBeNull();
    expect((await sheet()).transfers.lines).toEqual([]);
  });

  it('does not take the meeting or the member of another church, even if the service is skipped', async () => {
    const other = await openReconciliation(db, b.treasurerId, new Date('2026-12-06T20:00:00Z'));
    const stranger = (await createMember(db, b.treasurerId, { name: 'Persona Ajena', type: 'PERSON' })).id;

    await expect(
      recordCountTransfer(db, a.treasurerId, { reconciliationId: other.id, kind: 'OFFERING', memberId: '', concept: '', amount: '1.000', accountId: a.nequiId }),
    ).rejects.toThrow('No hay una conciliación abierta.');
    await expect(transfer({ kind: 'TITHE', memberId: stranger, amount: '1.000' })).rejects.toThrow('El miembro no existe.');
    const insert = asApp({ churchId: a.churchId }, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, income_class, account_id, recorded_by, counted_transfer_of_id)
         VALUES (gen_random_uuid(), $1, 'INCOME', '2026-12-06', 'Otra', 1000, $2, 'OFFERING', (SELECT id FROM money_accounts WHERE kind = 'REGULAR'), $3, $4)`,
        [a.churchId, general, a.treasurerId, other.id],
      ),
    );
    await expect(insert).rejects.toThrow(/foreign key/);
    expect(await entryLog()).toEqual([]);
  });

  it('the database only marks an income by transfer', async () => {
    const insert = asApp({ churchId: a.churchId }, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, income_class, account_id, recorded_by, counted_transfer_of_id)
         VALUES (gen_random_uuid(), $1, 'INCOME', '2026-12-06', 'Otra', 1000, $2, 'OFFERING', (SELECT id FROM money_accounts WHERE kind = 'CASH'), $3, $4)`,
        [a.churchId, general, a.treasurerId, meeting.id],
      ),
    );
    await expect(insert).rejects.toThrow('a transfer of the count is in a digital account');
  });

  it('another church sees none of them, and none is recorded once the meeting is closed', async () => {
    await transfer({ kind: 'OFFERING', amount: '95.000' });
    await openReconciliation(db, b.treasurerId, new Date('2026-12-06T20:00:00Z'));
    expect((await getReconciliations(db, b.treasurerId)).open!.count.transfers.lines).toEqual([]);

    await close();
    await expect(transfer({ kind: 'OFFERING', amount: '1.000' })).rejects.toThrow('La conciliación ya está cerrada');
  });
});
