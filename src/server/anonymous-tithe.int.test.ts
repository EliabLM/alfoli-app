import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  createMember,
  editEntry,
  getLedger,
  getReconciliations,
  listFunds,
  openReconciliation,
  recordIncome,
  reverseEntry,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let general: string;
let building: string;
let memberId: string;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  const funds = await listFunds(db, a.treasurerId);
  general = funds.find((fund) => fund.kind === 'GENERAL')!.id;
  building = funds.find((fund) => fund.kind === 'TITHE_OF_TITHES')!.id;
  memberId = (await createMember(db, a.treasurerId, { name: 'Familia Ríos Prueba', type: 'FAMILY' })).id;
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const income = () => ({ date: '2026-12-04', concept: '', amount: '50.000', accountId: a.nequiId });
const anonymous = () => recordIncome(db, a.treasurerId, { ...income(), fundId: general, incomeClass: 'TITHE', anonymous: true });

async function openMeeting() {
  return openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
}
const close = (reconciliationId: string) =>
  closeReconciliation(db, a.treasurerId, { reconciliationId, attendeeIds: [a.treasurerId] });

describe('recording an anonymous tithe', () => {
  it('saves it without a member, marked, and logs the mark', async () => {
    const saved = await anonymous();

    expect(saved).toMatchObject({ concept: 'Diezmo anónimo', memberId: null, anonymous: true });
    expect((await getLedger(db, a.pastorId)).rows).toMatchObject([{ concept: 'Diezmo anónimo', anonymous: true, memberName: null }]);
    expect((await auditLog(a.churchId)).at(-1)).toMatchObject({
      action: 'entry.created',
      after: { concept: 'Diezmo anónimo', memberId: null, anonymous: true },
    });
    expect((await getLedger(db, b.pastorId)).rows).toEqual([]);
  });

  it('counts a cash envelope in the tithes of the meeting and in the 10 %', async () => {
    await openMeeting();
    await recordIncome(db, a.treasurerId, { ...income(), amount: '120.000', accountId: a.cashId, fundId: general, incomeClass: 'TITHE', anonymous: true });
    await anonymous();

    const { open } = await getReconciliations(db, a.treasurerId);

    expect((await getLedger(db, a.treasurerId)).titheTotals.fortnight).toMatchObject({ total: 17_000_000n, envelopes: 12_000_000n, transfers: 5_000_000n });
    expect(open).toMatchObject({
      ledgerSummary: { cashTithes: { total: 12_000_000n, lines: [{ anonymous: true, concept: 'Diezmo anónimo' }] } },
    });
    expect(open!.distribution!.lines[0].parts).toEqual([{ accountId: a.cashId, amount: 1_700_000n }]);
  });

  it('takes a member while pending', async () => {
    const saved = await anonymous();

    await editEntry(db, a.treasurerId, saved.id, {
      ...income(), concept: saved.concept, fundId: general, incomeClass: 'TITHE', memberId, anonymous: false, ministryId: '', lineItemId: '', relatedParty: false,
    });

    expect((await getLedger(db, a.treasurerId)).rows).toMatchObject([{ concept: 'Diezmo', memberId, anonymous: false }]);
    expect((await auditLog(a.churchId)).at(-1)).toMatchObject({
      action: 'entry.updated',
      before: { anonymous: true, memberId: null },
      after: { anonymous: false, memberId },
    });
  });

  it('once reconciled it is reversed, and the reversal keeps the mark', async () => {
    const saved = await anonymous();
    await close((await openMeeting()).id);

    const reversal = await reverseEntry(db, a.treasurerId, saved.id, { reason: 'Repetido' }, new Date('2026-12-12T23:00:00Z'));

    expect(reversal).toMatchObject({ type: 'REVERSAL', anonymous: true, memberId: null });
    expect((await getLedger(db, a.treasurerId)).rows.at(-1)).toMatchObject({ anonymous: true, concept: 'Anulación: Diezmo anónimo' });
  });
});

describe('the database keeps the rule even without the service', () => {
  const insert = (fundId: string, incomeClass: 'TITHE' | 'OFFERING' | null, member: string | null, isAnonymous: boolean) =>
    asApp({ churchId: a.churchId }, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, income_class, account_id, member_id, anonymous, recorded_by)
         VALUES ($1, $2, 'INCOME', '2026-12-06', 'Directo', 1000, $3, $4, (SELECT id FROM money_accounts WHERE kind = 'CASH'), $5, $6, $7)`,
        [randomUUID(), a.churchId, fundId, incomeClass, member, isAnonymous, a.treasurerId],
      ),
    );

  it('refuses an anonymous tithe with a member', async () => {
    await expect(insert(general, 'TITHE', memberId, true)).rejects.toThrow(/entries_anonymous_without_member/);
  });

  it('accepts an offering with a member, and refuses a member on any other fund', async () => {
    await expect(insert(general, 'OFFERING', memberId, false)).resolves.toMatchObject({ rowCount: 1 });
    await expect(insert(building, null, memberId, false)).rejects.toThrow(/only a tithe or an offering carries a member/);
  });

  it('refuses an anonymous offering, and an anonymous income of any other fund', async () => {
    await expect(insert(general, 'OFFERING', null, true)).rejects.toThrow(/only a tithe is anonymous/);
    await expect(insert(building, null, null, true)).rejects.toThrow(/only a tithe is anonymous/);
  });

  it('refuses an income of the fund General that is neither a tithe nor an offering, and a class on any other fund', async () => {
    await expect(insert(general, null, null, false)).rejects.toThrow(/fund General/);
    await expect(insert(building, 'OFFERING', null, false)).rejects.toThrow(/fund General/);
    await expect(insert(building, 'TITHE', memberId, false)).rejects.toThrow(/fund General/);
  });

  it('refuses a tithe with neither a member nor the mark', async () => {
    await expect(insert(general, 'TITHE', null, false)).rejects.toThrow(/a tithe carries its member or is anonymous/);
  });

  it('refuses to turn a saved offering into an anonymous one', async () => {
    const saved = await recordIncome(db, a.treasurerId, { ...income(), fundId: general, incomeClass: 'OFFERING' });

    const update = asApp({ churchId: a.churchId }, (client) =>
      client.query('UPDATE entries SET anonymous = true WHERE id = $1', [saved.id]),
    );

    await expect(update).rejects.toThrow(/only a tithe is anonymous/);
  });

  it('refuses a reversal that drops the mark of its original', async () => {
    const saved = await anonymous();
    await close((await openMeeting()).id);

    const forged = asApp({ churchId: a.churchId }, (client) =>
      client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, income_class, account_id, recorded_by, reverses_id, reversal_reason)
         VALUES ($1, $2, 'REVERSAL', '2026-12-12', 'Anulación', 50000, $3, 'TITHE', (SELECT id FROM money_accounts WHERE kind = 'REGULAR'), $4, $5, 'Motivo')`,
        [randomUUID(), a.churchId, general, a.treasurerId, saved.id],
      ),
    );

    await expect(forged).rejects.toThrow(/inverse of its original/);
  });
});
