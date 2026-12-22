import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Unsent } from '@/domain/unsent';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import { flags } from './flags';
import { APP_UPDATED, createFund, createLineItem, createMinistry, getFundLedger, getLedger, listFunds, receiveUnsent } from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

const PREVIOUS = 'build-anterior';

let a: Church;
let general: string;
let fundId: string;
let ministryId: string;
let lineItemId: string;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  await flags.set(owner, { key: 'offline-mode', enabled: true, churchId: a.churchId, operator: 'prueba' });
  general = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  fundId = (await createFund(db, a.treasurerId, { name: 'Protemplo' })).id;
  ministryId = (await createMinistry(db, a.treasurerId, { name: 'Escuela dominical' })).id;
  lineItemId = (await createLineItem(db, a.treasurerId, { name: 'Servicios' })).id;
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

const receive = (item: Unsent) => receiveUnsent(db, a.treasurerId, item, `${a.churchId}:${a.treasurerId}`);

const base = (appVersion: string) => ({ submissionId: randomUUID(), deviceAt: new Date('2026-12-20T15:10:00Z'), appVersion });

const previousItems = (appVersion = PREVIOUS): Unsent[] => [
  {
    kind: 'INCOME',
    ...base(appVersion),
    input: { date: '2026-12-20', concept: 'Ofrenda del culto', amount: '46.000', fundId: general, incomeClass: 'OFFERING', accountId: a.cashId, memberId: '' },
  },
  {
    kind: 'EXPENSE',
    ...base(appVersion),
    input: {
      date: '2026-12-20',
      concept: 'Refrigerio',
      amount: '38.000',
      fundId: general,
      accountId: a.cashId,
      memberId: '',
      incomeClass: '',
      ministryId,
      lineItemId,
      relatedParty: false,
    },
  },
  {
    kind: 'ACCOUNT_TRANSFER',
    ...base(appVersion),
    input: { date: '2026-12-20', concept: '', amount: '20.000', fundId: general, fromAccountId: a.cashId, toAccountId: a.nequiId },
  },
  { kind: 'OUTFLOW', ...base(appVersion), input: { fundId, date: '2026-12-20', concept: 'Compra de pintura', amount: '9.000' } },
];

const stored = (churchId: string) =>
  asApp({ churchId }, async (client) =>
    (await client.query(`SELECT entity_id AS "entityId", device_at AS "deviceAt" FROM audit_logs WHERE action IN ('entry.created', 'outflow.created') ORDER BY seq`)).rows,
  );

describe('what was left Sin enviar by the previous version of the app (issue 446)', () => {
  it.each([PREVIOUS, '', 'development'])('accepts the four kinds marked with the version «%s» and saves each one once, even when it arrives twice', async (version) => {
    const items = previousItems(version);

    const first = [];
    for (const item of items) first.push(await receive(item));
    const again = [];
    for (const item of items) again.push(await receive(item));

    expect(first).toEqual(items.map(() => ({ sent: true, entryId: expect.any(String) })));
    expect(again).toEqual(first);
    expect((await getLedger(db, a.treasurerId)).rows).toHaveLength(3);
    expect((await getFundLedger(db, a.treasurerId, fundId))?.rows).toHaveLength(1);
    expect(await stored(a.churchId)).toHaveLength(4);
  });

  it('refuses with the reason of the update what the version of today cannot read, and saves nothing', async () => {
    const [income] = previousItems();
    const unreadable = [
      { ...income, kind: 'SOMETHING_ELSE' },
      { ...income, kind: '' },
      { ...income, deviceAt: new Date('not a date') },
      { ...income, deviceAt: '2026-12-20T15:10:00Z' },
    ] as unknown as Unsent[];

    for (const item of unreadable) expect(await receive(item)).toEqual({ sent: false, errors: [APP_UPDATED] });

    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
    expect(await stored(a.churchId)).toEqual([]);
  });

  it('refuses with its own reason, not the update one, what is readable but breaks a rule of today', async () => {
    const [income] = previousItems();

    const answer = await receive({ ...income, input: { ...income.input, accountId: '' } } as Unsent);

    expect(answer.sent).toBe(false);
    expect(answer).not.toEqual({ sent: false, errors: [APP_UPDATED] });
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
  });
});
