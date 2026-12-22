import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Unsent, UnsentMember } from '@/domain/unsent';
import { POST } from '@/app/api/sin-enviar/route';
import { church as makeChurch, type Church } from '@/test/church';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { createDb } from './db';
import { flags } from './flags';
import { createMember, listAuditLog, listFunds, listMembers, NotAllowedError, receiveUnsent, setMemberActive } from './treasury';

const session = vi.hoisted(() => ({ userId: '' }));
vi.mock('@/server/current', () => ({
  appAccess: async () => ({ ok: true, user: { id: session.userId, name: 'Ana Inventada', email: 'ana@ejemplo.test' }, church: null }),
}));

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

let a: Church;
let b: Church;
let general: string;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  for (const { churchId } of [a, b]) await flags.set(owner, { key: 'offline-mode', enabled: true, churchId, operator: 'prueba' });
  general = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  session.userId = a.treasurerId;
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

const ownerOf = (church: Church, userId: string) => `${church.churchId}:${userId}`;

const receive = (church: Church, userId: string, item: Unsent, who = ownerOf(church, userId)) => receiveUnsent(db, userId, item, who);

const member = (name: string, type = 'PERSON', deviceAt = new Date('2026-12-20T14:30:00Z')): UnsentMember => ({
  kind: 'MEMBER',
  submissionId: randomUUID(),
  deviceAt,
  appVersion: 'build-prueba',
  input: { name, type },
});

const tithe = (memberId: string): Unsent => ({
  kind: 'INCOME',
  submissionId: randomUUID(),
  deviceAt: new Date('2026-12-20T14:40:00Z'),
  appVersion: 'build-prueba',
  input: { date: '2026-12-20', concept: '', amount: '120.000', fundId: general, incomeClass: 'TITHE', accountId: a.cashId, memberId },
});

const names = async (church: Church) => (await listMembers(db, church.treasurerId)).map(({ name }) => name);

describe('receiving a member created without connection (issue 440)', () => {
  it('creates it with the id born in the browser, logs the device time, and the tithe that uses it is recorded', async () => {
    const item = member('Ríos Patiño');

    const answer = await receive(a, a.treasurerId, item);

    expect(answer).toEqual({ sent: true, entryId: item.submissionId });
    expect(await listMembers(db, a.treasurerId)).toMatchObject([{ id: item.submissionId, name: 'Ríos Patiño', type: 'PERSON', active: true }]);
    const logged = await asApp({ churchId: a.churchId }, async (client) =>
      (await client.query(`SELECT entity_id AS "entityId", user_id AS "userId", device_at AS "deviceAt" FROM audit_logs WHERE action = 'member.created'`)).rows,
    );
    expect(logged).toEqual([{ entityId: item.submissionId, userId: a.treasurerId, deviceAt: new Date('2026-12-20T14:30:00Z') }]);
    expect(await receive(a, a.treasurerId, tithe(item.submissionId))).toEqual({ sent: true, entryId: expect.any(String) });
  });

  it('creates it once when the same item arrives again, as the submission identifier says', async () => {
    const item = member('Ríos Patiño');

    const first = await receive(a, a.treasurerId, item);
    const again = await receive(a, a.treasurerId, item);

    expect(again).toEqual(first);
    expect(await names(a)).toEqual(['Ríos Patiño']);
    expect((await listAuditLog(db, a.pastorId)).rows.filter(({ action }) => action === 'member.created')).toHaveLength(1);
  });

  it.each(['FAMILIA prueba  sínred', 'familia prueba sinred', 'Familia Prueba Sinréd'])(
    'uses the member that already has the name «%s», without counting case or accents, and creates no other',
    async (typed) => {
      const existing = await createMember(db, a.treasurerId, { name: 'Familia Prueba Sinred', type: 'FAMILY' });
      const item = member(typed);

      const answer = await receive(a, a.treasurerId, item);
      const again = await receive(a, a.treasurerId, item);

      expect(answer).toEqual({ sent: true, entryId: existing.id });
      expect(again).toEqual(answer);
      expect(await listMembers(db, a.treasurerId)).toMatchObject([{ id: existing.id, name: 'Familia Prueba Sinred', type: 'FAMILY' }]);
      expect((await listAuditLog(db, a.pastorId)).rows.filter(({ action }) => action === 'member.created')).toHaveLength(1);
    },
  );

  it('does not know the id of the browser when it was resolved to another member: what used it must be pointed first', async () => {
    const existing = await createMember(db, a.treasurerId, { name: 'Familia Prueba Sinred', type: 'FAMILY' });
    const item = member('familia prueba sinred');
    await receive(a, a.treasurerId, item);

    expect(await receive(a, a.treasurerId, tithe(item.submissionId))).toEqual({ sent: false, errors: ['El miembro no existe.'] });
    expect(await receive(a, a.treasurerId, tithe(existing.id))).toEqual({ sent: true, entryId: expect.any(String) });
  });

  it('refuses with its reason a name that belongs to a deactivated member, and creates nothing', async () => {
    const existing = await createMember(db, a.treasurerId, { name: 'Familia Prueba Sinred', type: 'FAMILY' });
    await setMemberActive(db, a.treasurerId, existing.id, false);

    expect(await receive(a, a.treasurerId, member('FAMILIA prueba sinred'))).toEqual({
      sent: false,
      errors: ['Ya hay un miembro con ese nombre, desactivado. Actívelo en vez de crearlo de nuevo.'],
    });
    expect(await names(a)).toEqual(['Familia Prueba Sinred']);
  });

  it.each([
    ['without a name', member('   '), 'Escriba el nombre del miembro.'],
    ['with a type that does not exist', member('Ana Prueba', 'ROBOT'), 'El tipo del miembro debe ser persona, familia o empresa.'],
    ['with an id that is not an identifier', { ...member('Ana Prueba'), submissionId: 'no-es-un-id' }, 'Este miembro no se puede enviar: vuelva a crearlo.'],
  ])('refuses a member %s with the reason of today, and creates nothing', async (_, item, reason) => {
    expect(await receive(a, a.treasurerId, item)).toEqual({ sent: false, errors: [reason] });
    expect(await names(a)).toEqual([]);
  });

  it('refuses it for a pastor, for a church without the flag and for another person', async () => {
    await expect(receive(a, a.pastorId, member('Ana Prueba'))).rejects.toBeInstanceOf(NotAllowedError);
    await expect(receive(a, a.treasurerId, member('Ana Prueba'), ownerOf(b, b.treasurerId))).rejects.toBeInstanceOf(NotAllowedError);
    await flags.set(owner, { key: 'offline-mode', enabled: false, churchId: a.churchId, operator: 'prueba' });
    await expect(receive(a, a.treasurerId, member('Ana Prueba'))).rejects.toBeInstanceOf(NotAllowedError);
    expect(await names(a)).toEqual([]);
  });

  it('keeps each church to its own members, even with the same name', async () => {
    const item = member('Ríos Patiño');
    await receive(a, a.treasurerId, item);

    expect(await names(b)).toEqual([]);
    expect(await receive(b, b.treasurerId, member('Ríos Patiño'))).toEqual({ sent: true, entryId: expect.any(String) });
    expect(await names(a)).toEqual(['Ríos Patiño']);
    expect(await names(b)).toEqual(['Ríos Patiño']);
  });

  it('enters through the route as the browser sends it, with the fields as text', async () => {
    const item = member('Ríos Patiño', 'FAMILY');

    const response = await POST(
      new Request('http://127.0.0.1:3000/api/sin-enviar', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ item: { ...item, extra: 'x', input: { ...item.input, other: 1 } }, owner: ownerOf(a, a.treasurerId) }),
      }),
    );

    expect(await response.json()).toEqual({ sent: true, entryId: item.submissionId });
    expect(await listMembers(db, a.treasurerId)).toMatchObject([{ id: item.submissionId, name: 'Ríos Patiño', type: 'FAMILY' }]);
  });
});
