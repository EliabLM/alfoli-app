import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { DistributionLineInput } from '@/domain/distribution';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  createMember,
  getLedger,
  getMinutes,
  getReconciliations,
  listFunds,
  listLineItems,
  openReconciliation,
  recordIncome,
  reverseEntry,
  saveDistribution,
} from './treasury';

// The tithe of tithes is the first line of the distribution, and its only
// source (issue 167). Invented figures: never those of a church.

const db = createDb(process.env.DATABASE_URL_APP!);
const PESO = 100n;
const pesos = (amount: number) => BigInt(amount) * PESO;

let a: Church;
let b: Church;
let generalId: string;
let titheItemId: string;
let meeting: { id: string };

const MEETING = new Date('2026-12-06T20:00:00Z');
const NEXT_MEETING = new Date('2026-12-20T20:00:00Z');

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  generalId = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  titheItemId = (await listLineItems(db, a.treasurerId)).find((item) => item.kind === 'TITHE_OF_TITHES')!.id;
  await tithe('12.345.678');
  meeting = await openReconciliation(db, a.treasurerId, MEETING);
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

let members = 0;
/** A member's name has no digits: 12 → «Miembro inventado bc». */
const nextMemberName = () => `Miembro inventado ${String((members += 1)).replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)])}`;

async function tithe(amount: string, extra: { anonymous?: boolean } = {}) {
  const memberId = extra.anonymous ? undefined : (await createMember(db, a.treasurerId, { name: nextMemberName(), type: 'PERSON' })).id;
  return recordIncome(db, a.treasurerId, {
    date: '2026-12-04',
    concept: '',
    amount,
    fundId: generalId,
    incomeClass: 'TITHE',
    accountId: a.cashId,
    memberId,
    ...extra,
  });
}

const titheLine = (amount: string, accountId = a.cashId): DistributionLineInput => ({
  id: randomUUID(),
  lineItemId: titheItemId,
  concept: '',
  ministryId: null,
  parts: [{ accountId, amount }],
});
const save = (lines: DistributionLineInput[], reconciliationId = meeting.id) =>
  saveDistribution(db, a.treasurerId, { reconciliationId, lines });
const close = (reconciliationId = meeting.id) => closeReconciliation(db, a.treasurerId, { reconciliationId, attendeeIds: [a.treasurerId] });
const firstLine = async (userId = a.treasurerId) => (await getReconciliations(db, userId)).open!.distribution!.lines[0];
const transfers = async () => (await getLedger(db, a.treasurerId)).rows.filter((row) => row.type === 'FUND_TRANSFER');
const closedLog = async () => (await auditLog(a.churchId)).filter((entry) => entry.action === 'reconciliation.closed');

describe('the first line of the distribution', () => {
  it('proposes 10 % of the tithes truncated to thousands, and the pastor reads it too', async () => {
    const proposal = { lineItemId: titheItemId, parts: [{ accountId: a.cashId, amount: pesos(1_234_000) }] };

    expect(await firstLine()).toMatchObject(proposal);
    expect(await firstLine(a.pastorId)).toMatchObject(proposal);
    expect((await getReconciliations(db, a.treasurerId)).open!.distribution).toMatchObject({
      tithes: pesos(12_345_678),
      titheProposal: pesos(1_234_000),
    });
  });

  it('follows the tithes while untouched, anonymous ones included and net of a reversal', async () => {
    await close();
    const taken = (await getLedger(db, a.treasurerId)).rows.find((row) => row.type === 'INCOME')!;
    await tithe('15.000.000');
    await tithe('2.000.000', { anonymous: true });
    await reverseEntry(db, a.treasurerId, taken.id, { reason: 'Se registró dos veces' });
    await openReconciliation(db, a.treasurerId, NEXT_MEETING);

    // 15.000.000 + 2.000.000 − 12.345.678 = 4.654.322 → 465.000.
    expect((await firstLine()).parts[0].amount).toBe(pesos(465_000));
  });
});

describe('closing', () => {
  it('moves the proposal by that line when the treasurer never touched it, in one transfer', async () => {
    await close();

    const rows = await transfers();
    expect(rows).toEqual([
      expect.objectContaining({
        date: '2026-12-06',
        concept: 'Diezmo de diezmos',
        amount: pesos(1_234_000),
        fundName: 'General',
        transfer: { toFundName: 'Diezmo de diezmos', toAccountId: null, toAccountName: null },
        reconciled: true,
      }),
    ]);
    expect((await getReconciliations(db, a.treasurerId)).closed[0]).toMatchObject({ titheTransfer: pesos(1_234_000), entryCount: 2 });
    expect((await closedLog())[0].after).toMatchObject({ titheTransfer: '1234000.00', titheProposal: '1234000.00' });
  });

  it('moves what the treasurer put in the line', async () => {
    await save([titheLine('1.000.000', a.nequiId)]);
    await close();

    expect((await transfers()).map((row) => [row.accountName, row.amount])).toEqual([['Nequi del tesorero', pesos(1_000_000)]]);
    expect((await closedLog())[0].after).toMatchObject({ titheTransfer: '1000000.00', titheProposal: '1234000.00' });
  });

  it.each([
    ['in zero', () => [titheLine('')]],
    ['taken out', () => []],
  ])('moves nothing when the line is %s', async (_, lines) => {
    await save(lines());
    await close();

    expect(await transfers()).toEqual([]);
    expect((await getReconciliations(db, a.treasurerId)).closed[0]).toMatchObject({ titheTransfer: 0n });
  });
});

describe('only one line of the tithe of tithes per distribution (issue 228)', () => {
  const ONLY_ONE = 'El reparto solo puede tener una línea de «Diezmo de diezmos»: quite la otra.';
  const savedLines = async () => (await getReconciliations(db, a.treasurerId)).open!.distribution!.lines;

  it('refuses to save two, and changes nothing', async () => {
    const kept = titheLine('1.000.000');
    await save([kept]);
    const lines = await savedLines();
    const log = await auditLog(a.churchId);

    await expect(save([kept, titheLine('1.234.000', a.nequiId)])).rejects.toThrow(ONLY_ONE);

    expect(await savedLines()).toEqual(lines);
    expect(await auditLog(a.churchId)).toEqual(log);
  });

  it('does not close one that already had two saved, so the fund never gets it twice', async () => {
    await save([titheLine('1.234.000')]);
    // As the app of before let it be saved: a second line of the same line item.
    const second = randomUUID();
    await asApp({ churchId: a.churchId }, async (client) => {
      await client.query(
        `INSERT INTO distribution_lines (id, church_id, reconciliation_id, line_item_id, concept, position)
         VALUES ($1, $2, $3, $4, '', 1)`,
        [second, a.churchId, meeting.id, titheItemId],
      );
      await client.query(
        `INSERT INTO distribution_parts (id, church_id, line_id, account_id, amount, position) VALUES ($1, $2, $3, $4, 1234000, 0)`,
        [randomUUID(), a.churchId, second, a.cashId],
      );
    });

    await expect(close()).rejects.toThrow(ONLY_ONE);

    expect(await transfers()).toEqual([]);
    expect((await getReconciliations(db, a.treasurerId)).open).not.toBeNull();
  });
});

describe('the minutes of a meeting closed before the tithe of tithes was a line', () => {
  /** As the app of before closed it: the transfer of the count, with no line, and its amount in the reconciliation. */
  async function closedAsBefore() {
    const funds = await listFunds(db, a.treasurerId);
    const titheFundId = funds.find((fund) => fund.kind === 'TITHE_OF_TITHES')!.id;
    await asApp({ churchId: a.churchId }, async (client) => {
      await client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, to_fund_id, account_id, recorded_by)
         VALUES ($1, $2, 'FUND_TRANSFER', '2026-12-06', 'Traslado al Diezmo de diezmos', '1234567.00', $3, $4, $5, $6)`,
        [randomUUID(), a.churchId, generalId, titheFundId, a.cashId, a.treasurerId],
      );
      await client.query('UPDATE entries SET reconciliation_id = $1 WHERE reconciliation_id IS NULL', [meeting.id]);
      await client.query(`UPDATE reconciliations SET status = 'CLOSED', closed_at = now(), closed_by = $2, tithe_transfer = '1234567.00' WHERE id = $1`, [
        meeting.id,
        a.treasurerId,
      ]);
    });
  }

  it('shows its transfer as a line of the distribution, with the same figures', async () => {
    await closedAsBefore();

    const minutes = (await getMinutes(db, a.pastorId, meeting.id))!;
    const distribution = minutes.sheet.blocks.find((block) => block.kind === 'DISTRIBUTION')!;
    expect(distribution.rows.map((row) => [row.concept, row.amount])).toEqual([['Traslado al Diezmo de diezmos', 123_456_700n]]);
    expect(minutes.sheet.summary).toMatchObject({ total: pesos(12_345_678), distributed: 123_456_700n, left: pesos(11_111_111) });
    // Not truncated to thousands again: what was moved is what the book says.
    expect(minutes.titheTransfer).toBe(123_456_700n);
    expect(await getMinutes(db, b.treasurerId, meeting.id)).toBeNull();
  });
});
