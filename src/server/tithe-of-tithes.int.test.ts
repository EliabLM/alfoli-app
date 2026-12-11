import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  adjustTitheTransfer,
  closeReconciliation,
  createMember,
  getLedger,
  getReconciliations,
  listFunds,
  NotAllowedError,
  openReconciliation,
  recordIncome,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;
let meeting: { id: string };

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  await tithe('123.456');
  meeting = await openReconciliation(db, a.treasurerId, new Date('2026-12-06T20:00:00Z'));
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

let members = 0;
/** A member's name has no digits: 12 → «Miembro inventado bc». */
const nextMemberName = () => `Miembro inventado ${String((members += 1)).replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)])}`;
async function tithe(amount: string, church = a) {
  const fundId = (await listFunds(db, church.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  const member = await createMember(db, church.treasurerId, { name: nextMemberName(), type: 'PERSON' });
  return recordIncome(db, church.treasurerId, { date: '2026-12-04', concept: '', amount, fundId, incomeClass: 'TITHE', accountId: church.cashId, memberId: member.id });
}
const adjust = (amount: string, reconciliationId = meeting.id, userId = a.treasurerId) =>
  adjustTitheTransfer(db, userId, { reconciliationId, amount });
const close = () => closeReconciliation(db, a.treasurerId, { reconciliationId: meeting.id, attendeeIds: [a.treasurerId] });
const openTransfer = async (userId = a.treasurerId) => (await getReconciliations(db, userId)).open!.titheTransfer;
const transfers = async () => (await getLedger(db, a.treasurerId)).rows.filter((row) => row.type === 'FUND_TRANSFER');
const actions = async (action: string) => (await auditLog(a.churchId)).filter((entry) => entry.action === action);

describe('the proposal of the open reconciliation', () => {
  it('is 10 % of its tithes, truncated to thousands, and the pastor reads it too', async () => {
    const proposal = { tithes: 12_345_600n, proposal: 1_200_000n, amount: 1_200_000n, adjusted: false };

    expect(await openTransfer()).toEqual(proposal);
    expect(await openTransfer(a.pastorId)).toEqual(proposal);
  });
});

describe('adjustTitheTransfer', () => {
  it('keeps the chosen amount and logs the adjustment once', async () => {
    await adjust('10.000');
    await adjust('10.000');

    expect(await openTransfer()).toMatchObject({ proposal: 1_200_000n, amount: 1_000_000n, adjusted: true });
    expect(await actions('reconciliation.titheTransferAdjusted')).toEqual([
      expect.objectContaining({
        entityId: meeting.id,
        before: { titheTransfer: '12000.00' },
        after: { titheTransfer: '10000.00', titheProposal: '12000.00' },
      }),
    ]);
  });

  it('is only the treasurer’s, and not in the reconciliation of another church', async () => {
    const other = await openReconciliation(db, b.treasurerId, new Date('2026-12-06T20:00:00Z'));

    await expect(adjust('0', meeting.id, a.pastorId)).rejects.toBeInstanceOf(NotAllowedError);
    await expect(adjust('0', other.id)).rejects.toThrow('No hay una conciliación abierta.');

    expect(await openTransfer()).toMatchObject({ adjusted: false });
    expect(await openTransfer(b.treasurerId)).toEqual({ tithes: 0n, proposal: 0n, amount: 0n, adjusted: false });
    expect(await actions('reconciliation.titheTransferAdjusted')).toEqual([]);
  });
});

describe('closing', () => {
  it('records the transfer from the tithes to the Diezmo de diezmos, already reconciled', async () => {
    await close();

    const rows = await transfers();
    expect(rows).toEqual([
      expect.objectContaining({
        date: '2026-12-06',
        concept: 'Traslado al Diezmo de diezmos',
        amount: 1_200_000n,
        fundName: 'General',
        transfer: { toFundName: 'Diezmo de diezmos', toAccountId: null, toAccountName: null },
        reconciled: true,
      }),
    ]);
    expect((await getReconciliations(db, a.treasurerId)).closed[0]).toMatchObject({ titheTransfer: 1_200_000n, entryCount: 2 });
    expect((await actions('reconciliation.closed'))[0].after).toMatchObject({
      titheTransfer: '12000.00',
      titheProposal: '12000.00',
    });
    expect((await actions('entry.created')).map((entry) => entry.entityId)).toContain(rows[0].id);
  });

  it('records the adjusted amount', async () => {
    await adjust('5.000');
    await close();

    expect((await transfers()).map((row) => row.amount)).toEqual([500_000n]);
    expect((await actions('reconciliation.closed'))[0].after).toMatchObject({
      titheTransfer: '5000.00',
      titheProposal: '12000.00',
    });
  });

  it('records no transfer when it is zero, and nothing is left for the next one', async () => {
    await adjust('0');
    await close();
    await openReconciliation(db, a.treasurerId, new Date('2026-12-20T20:00:00Z'));

    expect(await transfers()).toEqual([]);
    expect((await getReconciliations(db, a.treasurerId)).closed[0]).toMatchObject({ titheTransfer: 0n });
    expect(await openTransfer()).toEqual({ tithes: 0n, proposal: 0n, amount: 0n, adjusted: false });
  });

  it('does not change the amount of a closed one, not even skipping the service', async () => {
    await close();

    await expect(adjust('0')).rejects.toThrow('La conciliación ya está cerrada');
    await expect(
      asApp({ churchId: a.churchId }, (client) =>
        client.query('UPDATE reconciliations SET tithe_transfer = 1 WHERE id = $1', [meeting.id]),
      ),
    ).rejects.toThrow('is closed');
  });
});
