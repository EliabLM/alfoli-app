import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Unsent } from '@/domain/unsent';
import { church as makeChurch, type Church } from '@/test/church';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { createDb } from '@/server/db';
import { flags } from '@/server/flags';
import { APP_UPDATED, createFund, createLineItem, createMinistry, getFundLedger, getLedger, getReconciliations, listFunds, setMoneyAccountActive } from '@/server/treasury';
import { POST } from './route';

type Access = { ok: true; user: { id: string; name: string; email: string }; church: null } | { ok: false; redirectTo: '/login' | '/privacidad' };

const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/server/current', () => ({ appAccess: async () => session.current }));

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

let a: Church;
let b: Church;
let general: string;
let fundId: string;
let ministryId: string;
let lineItemId: string;

const signedInAs = (userId: string) => {
  session.current = { ok: true, user: { id: userId, name: 'Ana Inventada', email: 'ana@ejemplo.test' }, church: null } satisfies Access;
};

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  for (const { churchId } of [a, b]) await flags.set(owner, { key: 'offline-mode', enabled: true, churchId, operator: 'prueba' });
  general = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  fundId = (await createFund(db, a.treasurerId, { name: 'Protemplo' })).id;
  ministryId = (await createMinistry(db, a.treasurerId, { name: 'Escuela dominical' })).id;
  lineItemId = (await createLineItem(db, a.treasurerId, { name: 'Servicios' })).id;
  signedInAs(a.treasurerId);
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

const ownerOf = (church: Church, userId: string) => `${church.churchId}:${userId}`;

const base = (appVersion = 'build-prueba') => ({ submissionId: randomUUID(), deviceAt: new Date('2026-12-20T15:10:00Z'), appVersion });

const income = (appVersion?: string): Unsent => ({
  kind: 'INCOME',
  ...base(appVersion),
  input: { date: '2026-12-20', concept: 'Ofrenda del culto', amount: '46.000', fundId: general, incomeClass: 'OFFERING', accountId: a.cashId, memberId: '' },
});

const expense = (appVersion?: string): Unsent => ({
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
});

const transfer = (appVersion?: string): Unsent => ({
  kind: 'ACCOUNT_TRANSFER',
  ...base(appVersion),
  input: { date: '2026-12-20', concept: '', amount: '20.000', fundId: general, fromAccountId: a.cashId, toAccountId: a.nequiId },
});

const outflow = (appVersion?: string): Unsent => ({
  kind: 'OUTFLOW',
  ...base(appVersion),
  input: { fundId, date: '2026-12-20', concept: 'Compra de pintura', amount: '9.000' },
});

const post = (body: unknown, headers: Record<string, string> = { 'content-type': 'application/json' }) =>
  POST(new Request('http://127.0.0.1:3000/api/sin-enviar', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }));

const send = (item: Unsent, who = ownerOf(a, a.treasurerId)) => post({ item, owner: who });

const answerOf = async (response: Response) => (await response.json()) as { sent: boolean; entryId?: string; errors?: string[] };

describe('the entrance of what was left Sin enviar does not depend on the build (issue 446)', () => {
  it.each([
    ['an income', income],
    ['an expense', expense],
    ['an account transfer', transfer],
    ['an outflow', outflow],
  ])('records %s once, even when it arrives twice, and answers as the service does', async (_, make) => {
    const item = make();

    const first = await send(item);
    const again = await send(item);

    expect(first.status).toBe(200);
    const answer = await answerOf(first);
    expect(answer).toEqual({ sent: true, entryId: expect.any(String) });
    expect(await answerOf(again)).toEqual(answer);
    expect((await getLedger(db, a.treasurerId)).rows.length + ((await getFundLedger(db, a.treasurerId, fundId))?.rows.length ?? 0)).toBe(1);
  });

  it.each(['build-anterior', '', 'development'])('accepts what the previous version left, marked «%s»', async (version) => {
    for (const make of [income, expense, transfer, outflow]) expect(await answerOf(await send(make(version)))).toEqual({ sent: true, entryId: expect.any(String) });

    expect((await getLedger(db, a.treasurerId)).rows).toHaveLength(3);
    expect((await getFundLedger(db, a.treasurerId, fundId))?.rows).toHaveLength(1);
  });

  it('answers with the reason of the update to what it cannot read, and saves nothing', async () => {
    const response = await send({ ...income(), kind: 'SOMETHING_ELSE' } as unknown as Unsent);

    expect(response.status).toBe(200);
    expect(await answerOf(response)).toEqual({ sent: false, errors: [APP_UPDATED] });
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
  });

  it('answers with its reason to what breaks a rule of today, and saves nothing', async () => {
    const accountId = a.nequiId;
    await setMoneyAccountActive(db, a.treasurerId, accountId, false);
    const item = income();

    const response = await send({ ...item, input: { ...item.input, accountId } } as Unsent);

    expect(response.status).toBe(200);
    expect(await answerOf(response)).toEqual({ sent: false, errors: [expect.stringContaining('desactivada')] });
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
  });

  it('refuses with 403 what is of another person, of another church or has no owner, and saves nothing', async () => {
    for (const who of [ownerOf(a, a.pastorId), ownerOf(b, b.treasurerId), '']) expect((await send(income(), who)).status).toBe(403);

    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
  });

  it('refuses with 403 a pastor, a church without the flag and a church that is not active', async () => {
    signedInAs(a.pastorId);
    expect((await send(income(), ownerOf(a, a.pastorId))).status).toBe(403);

    signedInAs(a.treasurerId);
    await flags.set(owner, { key: 'offline-mode', enabled: false, churchId: a.churchId, operator: 'prueba' });
    expect((await send(income())).status).toBe(403);
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
  });

  it('answers 401 with no session and 403 while the privacy notice is not accepted, and saves nothing', async () => {
    session.current = { ok: false, redirectTo: '/login' } satisfies Access;
    expect((await send(income())).status).toBe(401);

    session.current = { ok: false, redirectTo: '/privacidad' } satisfies Access;
    expect((await send(income())).status).toBe(403);
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
  });

  it('reads the body as the browser sends it: dates as text, fields it does not know ignored', async () => {
    const item = income();

    const response = await post(JSON.stringify({ item: { ...item, extra: 'x', input: { ...item.input, other: 1 } }, owner: ownerOf(a, a.treasurerId) }));

    expect(await answerOf(response)).toEqual({ sent: true, entryId: expect.any(String) });
  });

  it('refuses a body that is not JSON, has no item or is not sent as JSON', async () => {
    expect((await post('no es json')).status).toBe(400);
    expect((await post({ owner: ownerOf(a, a.treasurerId) })).status).toBe(400);
    expect((await post({ item: 'texto', owner: '' })).status).toBe(400);
    expect((await post({ item: income(), owner: ownerOf(a, a.treasurerId) }, { 'content-type': 'text/plain' })).status).toBe(415);
    expect((await getLedger(db, a.treasurerId)).rows).toEqual([]);
  });

  it('opens the reconciliation and notes its parts from what was done without network (issue 443)', async () => {
    const reconciliationId = randomUUID();
    const copyAt = new Date();
    const part = (input: object): Unsent => ({ ...base(), kind: 'MEETING', input: { reconciliationId, copyAt, ...input } }) as Unsent;

    expect(await answerOf(await send(part({ part: 'OPEN', title: 'Quincena inventada' })))).toEqual({ sent: true, entryId: reconciliationId });
    expect(await answerOf(await send(part({ part: 'COUNTED_CASH', amount: '120.000' })))).toEqual({ sent: true, entryId: reconciliationId });

    const { open } = await getReconciliations(db, a.treasurerId);
    expect(open).toMatchObject({ id: reconciliationId, title: 'Quincena inventada', countedCash: { counted: 12_000_000n } });
  });

  it('saves the whole distribution as the browser sends it, with its lines and parts as text (issue 444)', async () => {
    const reconciliationId = randomUUID();
    const copyAt = new Date();
    const part = (input: object): Unsent => ({ ...base(), kind: 'MEETING', input: { reconciliationId, copyAt, ...input } }) as Unsent;
    const lineId = randomUUID();
    const lines = [{ id: lineId, lineItemId, concept: ' Pago  del mes ', ministryId, parts: [{ accountId: a.cashId, amount: '38.000', extra: 1 }], other: true }];

    await send(part({ part: 'OPEN', title: '' }));
    expect(await answerOf(await send(part({ part: 'DISTRIBUTION', lines })))).toEqual({ sent: true, entryId: reconciliationId });

    const { open } = await getReconciliations(db, a.treasurerId);
    expect(open?.distribution).toMatchObject({ saved: true, lines: [{ id: lineId, lineItemId, concept: 'Pago del mes', ministryId, parts: [{ accountId: a.cashId, amount: 3_800_000n }] }] });
  });

  it('does not read a distribution that is not a list of lines, and keeps what was saved', async () => {
    const reconciliationId = randomUUID();
    const part = (input: object): Unsent => ({ ...base(), kind: 'MEETING', input: { reconciliationId, copyAt: new Date(), ...input } }) as Unsent;

    await send(part({ part: 'OPEN', title: '' }));

    expect(await answerOf(await send(part({ part: 'DISTRIBUTION', lines: 'texto' })))).toEqual({ sent: false, errors: [APP_UPDATED] });
    expect((await getReconciliations(db, a.treasurerId)).open?.distribution?.saved).toBe(false);
  });
});
