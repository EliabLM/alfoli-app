import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { DistributionLineInput } from '@/domain/distribution';
import type { Unsent } from '@/domain/unsent';
import type { MeetingPart } from '@/domain/unsent-meeting';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import { flags } from './flags';
import {
  closeReconciliation,
  createLineItem,
  getReconciliations,
  listFunds,
  listLineItems,
  listMinistries,
  openReconciliation,
  receiveUnsent,
  recordIncome,
  saveDistribution,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

let a: Church;
let b: Church;
let general: string;
let administration: string;
let items: Record<string, string>;
let meeting: { id: string };

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  for (const { churchId } of [a, b]) await flags.set(owner, { key: 'offline-mode', enabled: true, churchId, operator: 'prueba' });
  general = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  administration = (await listMinistries(db, a.treasurerId)).find((ministry) => ministry.kind === 'ADMINISTRATION')!.id;
  await createLineItem(db, a.treasurerId, { name: 'Arriendo' });
  items = Object.fromEntries((await listLineItems(db, a.treasurerId)).map((item) => [item.name, item.id]));
  await recordIncome(db, a.treasurerId, {
    date: '2026-12-13',
    concept: 'Diezmo',
    amount: '3.250.000',
    fundId: general,
    accountId: a.cashId,
    incomeClass: 'TITHE',
    anonymous: true,
  });
  meeting = await openReconciliation(db, a.treasurerId, new Date('2026-12-16T20:00:00Z'));
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

const receive = (item: Unsent, church = a) => receiveUnsent(db, church.treasurerId, item, `${church.churchId}:${church.treasurerId}`);

const deviceAt = new Date('2026-12-20T14:50:00Z');
const longAgo = new Date('2026-12-20T13:00:00Z');
const later = () => new Date(Date.now() + 60_000);

const part = (reconciliationId: string, lines: DistributionLineInput[], copyAt = longAgo): Unsent => {
  const input: MeetingPart = { part: 'DISTRIBUTION', lines };
  return { kind: 'MEETING', submissionId: randomUUID(), deviceAt, appVersion: 'build-prueba', input: { ...input, reconciliationId, copyAt } };
};

const line = (lineItemId: string, parts: [string, string][], extra: Partial<DistributionLineInput> = {}): DistributionLineInput => ({
  id: randomUUID(),
  lineItemId,
  concept: '',
  ministryId: null,
  parts: parts.map(([accountId, amount]) => ({ accountId, amount })),
  ...extra,
});

const rent = (amount: string, extra: Partial<DistributionLineInput> = {}) =>
  line(items['Arriendo'], [[a.cashId, amount]], { ministryId: administration, ...extra });

const stored = (churchId: string) =>
  asApp({ churchId }, async (client) =>
    (
      await client.query(
        `SELECT l.id, l.line_item_id AS "lineItemId", l.concept, p.amount::text AS amount
         FROM distribution_lines l JOIN distribution_parts p ON p.line_id = l.id ORDER BY l.position`,
      )
    ).rows,
  );

const logs = (churchId: string, action: string) =>
  asApp({ churchId }, async (client) =>
    (await client.query(`SELECT entity_id AS "entityId", before, after, device_at AS "deviceAt" FROM audit_logs WHERE action = $1 ORDER BY seq`, [action])).rows,
  );

describe('the distribution as a part noted without connection (issue 444)', () => {
  it('saves the whole distribution that arrives, with the device time in the Bitácora', async () => {
    const lines = [rent('800.000'), line(items['Diezmo de diezmos'], [[a.cashId, '325.000']])];

    expect(await receive(part(meeting.id, lines))).toEqual({ sent: true, entryId: meeting.id });

    expect(await stored(a.churchId)).toMatchObject([
      { id: lines[0].id, lineItemId: items['Arriendo'], amount: '800000.00' },
      { id: lines[1].id, lineItemId: items['Diezmo de diezmos'], amount: '325000.00' },
    ]);
    expect((await getReconciliations(db, a.pastorId)).open?.distribution).toMatchObject({ saved: true });
    expect(await logs(a.churchId, 'reconciliation.distributionLineAdded')).toMatchObject([{ entityId: meeting.id, deviceAt }, { entityId: meeting.id, deviceAt }]);
  });

  it('saves it once when the same distribution arrives again', async () => {
    const item = part(meeting.id, [rent('800.000')]);

    const first = await receive(item);
    const again = await receive(item);

    expect(again).toEqual(first);
    expect(await stored(a.churchId)).toHaveLength(1);
    expect(await logs(a.churchId, 'reconciliation.distributionLineAdded')).toHaveLength(1);
    expect(await logs(a.churchId, 'reconciliation.changeOverwritten')).toEqual([]);
  });

  it('keeps the last one that arrives and says it stepped on one saved after the copy, which stays in the Bitácora', async () => {
    await saveDistribution(db, a.treasurerId, { reconciliationId: meeting.id, lines: [rent('500.000')] });
    const mine = [rent('800.000')];

    const answer = await receive(part(meeting.id, mine));

    expect(answer).toEqual({
      sent: true,
      entryId: meeting.id,
      overwritten: { part: 'DISTRIBUTION', changedAt: expect.any(Date), before: '1 línea, $500.000', after: '1 línea, $800.000' },
    });
    expect(await stored(a.churchId)).toMatchObject([{ id: mine[0].id, amount: '800000.00' }]);
    expect(await logs(a.churchId, 'reconciliation.changeOverwritten')).toMatchObject([
      { entityId: meeting.id, before: { part: 'DISTRIBUTION', value: '1 línea, $500.000' }, after: { part: 'DISTRIBUTION', value: '1 línea, $800.000' }, deviceAt },
    ]);
  });

  it('says nothing when the saved one is older than the copy, or when it is the same', async () => {
    const same = rent('500.000');
    await saveDistribution(db, a.treasurerId, { reconciliationId: meeting.id, lines: [same] });

    expect(await receive(part(meeting.id, [rent('800.000')], later()))).toEqual({ sent: true, entryId: meeting.id });
    const [saved] = await stored(a.churchId);
    expect(await receive(part(meeting.id, [{ ...rent('800.000'), id: saved.id }]))).toEqual({ sent: true, entryId: meeting.id });

    expect(await logs(a.churchId, 'reconciliation.changeOverwritten')).toEqual([]);
  });

  it('lands on the one opened on the device once it joins the open one', async () => {
    const id = randomUUID();
    const opened: Unsent = {
      kind: 'MEETING',
      submissionId: randomUUID(),
      deviceAt,
      appVersion: 'build-prueba',
      input: { part: 'OPEN', title: '', reconciliationId: id, copyAt: longAgo },
    };

    expect(await receive(opened)).toEqual({ sent: true, entryId: meeting.id });
    expect(await receive(part(id, [rent('800.000')]))).toEqual({ sent: true, entryId: meeting.id });

    expect(await stored(a.churchId)).toMatchObject([{ lineItemId: items['Arriendo'], amount: '800000.00' }]);
  });

  it('refuses a distribution that does not hold, with the reason the server gives', async () => {
    expect(await receive(part(meeting.id, [line(randomUUID(), [[a.cashId, '1.000']])]))).toEqual({ sent: false, errors: ['El rubro no existe.'] });
    expect(await receive(part(meeting.id, [line(items['Arriendo'], [[randomUUID(), '1.000']])]))).toEqual({ sent: false, errors: ['La cuenta no existe.'] });
    expect(await stored(a.churchId)).toEqual([]);
  });

  it('refuses what was noted on one already closed from another device', async () => {
    await closeReconciliation(db, a.treasurerId, { reconciliationId: meeting.id, attendeeIds: [a.treasurerId] });

    expect(await receive(part(meeting.id, [rent('800.000')]))).toEqual({ sent: false, errors: ['La conciliación ya está cerrada: no se reabre.'] });
  });

  it('refuses a distribution of a reconciliation that is not of the church', async () => {
    const other = await openReconciliation(db, b.treasurerId);

    expect(await receive(part(other.id, [rent('800.000')]))).toEqual({ sent: false, errors: ['No hay una conciliación abierta.'] });
    expect(await stored(b.churchId)).toEqual([]);
  });
});

describe('the Copia guardada of the distribution (issue 444)', () => {
  const copyOf = async () => (await getReconciliations(db, a.treasurerId, new Date(), { copy: true })).copy!;

  it('carries what the open distribution shows and what the General fund holds in each account', async () => {
    const { open } = await getReconciliations(db, a.treasurerId);

    expect((await copyOf()).distribution).toEqual({
      saved: open!.distribution!.saved,
      fromPrevious: open!.distribution!.fromPrevious,
      lines: open!.distribution!.lines.map((one) => ({ ...one, id: expect.any(String) })),
      lineItems: open!.distribution!.lineItems,
      ministries: open!.distribution!.ministries,
      balances: { [a.cashId]: 325_000_000n },
    });
  });

  it('carries the saved lines once the distribution was saved', async () => {
    await saveDistribution(db, a.treasurerId, { reconciliationId: meeting.id, lines: [rent('800.000')] });

    expect((await copyOf()).distribution).toMatchObject({ saved: true, lines: [{ lineItemId: items['Arriendo'], parts: [{ accountId: a.cashId, amount: 80_000_000n }] }] });
  });

  it('carries the template when there is no open reconciliation, for one opened on the device', async () => {
    await closeReconciliation(db, a.treasurerId, { reconciliationId: meeting.id, attendeeIds: [a.treasurerId] });

    expect((await copyOf()).distribution).toMatchObject({ saved: false, fromPrevious: true });
  });
});
