import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  createMember,
  deleteEntry,
  editEntry,
  getLedger,
  getLedgerPage,
  getMemberPage,
  getMinutes,
  getReconciliations,
  listFunds,
  openReconciliation,
  recordIncome,
  reverseEntry,
  setMemberActive,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let general: string;
let rincon: { id: string };

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  general = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  rincon = await createMember(db, a.treasurerId, { name: 'Rincón Ortega', type: 'FAMILY' });
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const offering = (extra: Partial<Parameters<typeof recordIncome>[2]> = {}) => ({
  date: '2026-12-06',
  concept: '',
  amount: '150.000',
  fundId: general,
  incomeClass: 'OFFERING' as const,
  accountId: a.nequiId,
  ...extra,
});

const tithe = (extra: Partial<Parameters<typeof recordIncome>[2]> = {}) => offering({ incomeClass: 'TITHE', ...extra });

const form = (entry: Awaited<ReturnType<typeof recordIncome>>, change: Record<string, unknown> = {}) => ({
  date: entry.date,
  concept: entry.concept,
  amount: '150.000',
  fundId: general,
  incomeClass: entry.incomeClass ?? '',
  accountId: entry.accountId,
  memberId: entry.memberId ?? '',
  ministryId: '',
  lineItemId: '',
  relatedParty: false,
  ...change,
});

const entryLog = async (churchId: string) => (await auditLog(churchId)).filter((entry) => entry.entity === 'Entry');

const close = async (church: Church, instant = '2026-12-07T20:00:00Z') => {
  const { id } = await openReconciliation(db, church.treasurerId, new Date(instant));
  await closeReconciliation(db, church.treasurerId, { reconciliationId: id, attendeeIds: [church.treasurerId] });
  return id;
};

describe('an offering with its member', () => {
  it('is recorded with the member, not anonymous, and the ledger shows the name to the treasurer and the pastor', async () => {
    const saved = await recordIncome(db, a.treasurerId, offering({ memberId: rincon.id }));

    expect(saved).toMatchObject({ concept: 'Ofrenda', incomeClass: 'OFFERING', memberId: rincon.id, anonymous: false });
    for (const reader of [a.treasurerId, a.pastorId]) {
      expect((await getLedger(db, reader)).rows).toEqual([
        expect.objectContaining({ concept: 'Ofrenda', memberId: rincon.id, memberName: 'Rincón Ortega', anonymous: false, income: 15_000_000n }),
      ]);
    }
  });

  it('can be an envelope of cash too: the loose cash of the ledger carries its member', async () => {
    const saved = await recordIncome(db, a.treasurerId, offering({ accountId: a.cashId, memberId: rincon.id }));

    expect(saved).toMatchObject({ accountId: a.cashId, memberId: rincon.id });
    expect((await getLedger(db, a.treasurerId)).rows).toMatchObject([{ accountName: 'Efectivo', memberName: 'Rincón Ortega' }]);
  });

  it('is logged by id only, as a tithe is', async () => {
    const saved = await recordIncome(db, a.treasurerId, offering({ memberId: rincon.id }));

    expect(await entryLog(a.churchId)).toEqual([
      expect.objectContaining({
        action: 'entry.created',
        entityId: saved.id,
        after: { type: 'INCOME', date: '2026-12-06', concept: 'Ofrenda', amount: '150000.00', fundId: general, incomeClass: 'OFFERING', accountId: a.nequiId, memberId: rincon.id },
      }),
    ]);
    expect(JSON.stringify(await auditLog(a.churchId))).not.toContain('Rincón');
  });

  it('does not take an anonymous offering, nor the member of another church or a deactivated one', async () => {
    const stranger = await createMember(db, b.treasurerId, { name: 'Otra Iglesia', type: 'PERSON' });
    await setMemberActive(db, a.treasurerId, rincon.id, false);

    await expect(recordIncome(db, a.treasurerId, offering({ anonymous: true }))).rejects.toMatchObject({ errors: ['Solo un diezmo puede ser anónimo.'] });
    await expect(recordIncome(db, a.treasurerId, offering({ memberId: stranger.id }))).rejects.toMatchObject({ errors: ['El miembro no existe.'] });
    await expect(recordIncome(db, a.treasurerId, offering({ memberId: rincon.id }))).rejects.toMatchObject({
      errors: ['El miembro «Rincón Ortega» está inactivo: actívelo o elija otro.'],
    });
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
  });

  it('lets a pastor read it but not record one', async () => {
    await expect(recordIncome(db, a.pastorId, offering({ memberId: rincon.id }))).rejects.toThrow();
  });

  it('comes out when the ledger is filtered by its member, with the tithes of the member', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Prueba', type: 'PERSON' });
    await recordIncome(db, a.treasurerId, tithe({ concept: 'Diezmo de Rincón', memberId: rincon.id }));
    await recordIncome(db, a.treasurerId, offering({ concept: 'Ofrenda de Rincón', memberId: rincon.id }));
    await recordIncome(db, a.treasurerId, offering({ concept: 'Ofrenda sin nombre' }));
    await recordIncome(db, a.treasurerId, offering({ concept: 'Ofrenda de Ana', memberId: ana.id }));

    const { page } = await getLedgerPage(db, a.pastorId, { filters: { memberId: rincon.id } });

    expect(page.rows.map((row) => row.concept).sort()).toEqual(['Diezmo de Rincón', 'Ofrenda de Rincón']);
  });
});

describe('correcting the member of a pending offering', () => {
  it('assigns, changes and removes it, logging the ids before and after', async () => {
    const ana = await createMember(db, a.treasurerId, { name: 'Ana Prueba', type: 'PERSON' });
    const saved = await recordIncome(db, a.treasurerId, offering());

    await editEntry(db, a.treasurerId, saved.id, form(saved, { memberId: rincon.id }));
    await editEntry(db, a.treasurerId, saved.id, form(saved, { memberId: ana.id }));
    await editEntry(db, a.treasurerId, saved.id, form(saved, { memberId: '' }));

    const [, ...edits] = await entryLog(a.churchId);
    expect(edits.map(({ before, after }) => [(before as { memberId: string | null }).memberId, (after as { memberId: string | null }).memberId])).toEqual([
      [null, rincon.id],
      [rincon.id, ana.id],
      [ana.id, null],
    ]);
    expect((await getLedger(db, a.treasurerId)).rows).toMatchObject([{ memberId: null, memberName: null, anonymous: false }]);
  });

  it('keeps the member when the class changes between tithe and offering', async () => {
    const saved = await recordIncome(db, a.treasurerId, offering({ memberId: rincon.id }));

    const asTithe = await editEntry(db, a.treasurerId, saved.id, form(saved, { incomeClass: 'TITHE', concept: '' }));
    expect(asTithe).toMatchObject({ incomeClass: 'TITHE', memberId: rincon.id, concept: 'Diezmo' });

    const back = await editEntry(db, a.treasurerId, saved.id, form(saved, { incomeClass: 'OFFERING', concept: '', memberId: rincon.id }));
    expect(back).toMatchObject({ incomeClass: 'OFFERING', memberId: rincon.id, concept: 'Ofrenda' });
  });

  it('keeps the deactivated member it already had, and can still be deleted', async () => {
    const saved = await recordIncome(db, a.treasurerId, offering({ memberId: rincon.id }));
    await setMemberActive(db, a.treasurerId, rincon.id, false);

    await expect(editEntry(db, a.treasurerId, saved.id, form(saved, { amount: '160.000' }))).resolves.toMatchObject({ memberId: rincon.id });
    await deleteEntry(db, a.treasurerId, saved.id);
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
  });

  it('is not changed once reconciled: it is reversed, and the reversal carries the same member', async () => {
    const saved = await recordIncome(db, a.treasurerId, offering({ memberId: rincon.id }));
    await close(a);

    await expect(editEntry(db, a.treasurerId, saved.id, form(saved, { memberId: '' }))).rejects.toMatchObject({
      errors: ['El movimiento ya está conciliado: no se edita ni se borra, solo se anula.'],
    });
    const reversal = await reverseEntry(db, a.treasurerId, saved.id, { reason: 'Era de otra familia' }, new Date('2026-12-12T23:00:00Z'));

    expect(reversal).toMatchObject({ type: 'REVERSAL', memberId: rincon.id, anonymous: false, incomeClass: 'OFFERING' });
    expect((await getLedger(db, a.pastorId)).rows.at(-1)).toMatchObject({ memberName: 'Rincón Ortega', concept: 'Anulación: Ofrenda' });
  });
});

describe('what an offering with a member does not change', () => {
  const figures = async () => {
    const { open } = await getReconciliations(db, a.treasurerId);
    const ledger = await getLedger(db, a.treasurerId);
    const members = (await getMemberPage(db, a.treasurerId)).page.rows.map(({ id, titheCount, lastTitheOn }) => ({ id, titheCount, lastTitheOn }));
    const summary = open!.ledgerSummary;
    const counted = Object.fromEntries(Object.entries(summary).map(([group, { count, total }]) => [group, { count, total }]));
    const distribution = { ...open!.distribution, lines: open!.distribution!.lines.map((line) => ({ ...line, id: null })) };
    return { titheTotals: ledger.titheTotals, total: ledger.total, summary: counted, distribution, members };
  };

  it('leaves the totals of tithes, the summary of the fortnight, the 10 % and the tithes of the member as they were', async () => {
    await openReconciliation(db, a.treasurerId, new Date('2026-12-07T20:00:00Z'));
    await recordIncome(db, a.treasurerId, tithe({ memberId: rincon.id }));
    await recordIncome(db, a.treasurerId, tithe({ accountId: a.cashId, anonymous: true, amount: '70.000' }));
    const gift = await recordIncome(db, a.treasurerId, offering({ accountId: a.cashId, amount: '90.000' }));
    const without = await figures();

    await editEntry(db, a.treasurerId, gift.id, form(gift, { amount: '90.000', memberId: rincon.id }));

    expect(await figures()).toEqual(without);
  });

  it('puts the name of the offering in the minutes without moving any figure', async () => {
    const generalOf = async (church: Church) => (await listFunds(db, church.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
    const twin = await createMember(db, b.treasurerId, { name: 'Familia Gemela', type: 'FAMILY' });
    const record = async (church: Church, memberId: string, named: boolean) => {
      const fundId = await generalOf(church);
      await recordIncome(db, church.treasurerId, tithe({ fundId, accountId: church.nequiId, memberId }));
      await recordIncome(db, church.treasurerId, offering({ fundId, accountId: church.cashId, amount: '90.000', ...(named && { memberId }) }));
      return close(church);
    };
    const named = await record(a, rincon.id, true);
    const plain = await record(b, twin.id, false);

    const withName = (await getMinutes(db, a.pastorId, named))!.sheet;
    const withoutName = (await getMinutes(db, b.pastorId, plain))!.sheet;

    const offerings = (sheet: typeof withName) => sheet.blocks.find((block) => block.kind === 'OFFERINGS')!;
    expect(offerings(withName).rows).toMatchObject([{ concept: 'Ofrenda', memberName: 'Rincón Ortega' }]);
    expect(offerings(withoutName).rows).toMatchObject([{ concept: 'Ofrenda', memberName: null }]);
    expect(withName.summary).toEqual(withoutName.summary);
    expect(withName.blocks.map((block) => [block.kind, block.subtotal])).toEqual(withoutName.blocks.map((block) => [block.kind, block.subtotal]));
  });
});
