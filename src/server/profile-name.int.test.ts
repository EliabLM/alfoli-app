import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church, type Church } from '@/test/church';
import { auth } from './auth';
import { getDb } from './db';
import { changeName } from './profile';
import { acceptInvitation, invitePastor, listAuditLog } from './treasury';

/** The change of name from Perfil (spec #79, stories 7 to 9, 16 and 21). */
const db = getDb();

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const PASSWORD = 'clave-segura-123';

let a: Church;
let b: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await church(db, 'Iglesia A');
  b = await church(db, 'Iglesia B');
});

const nameOf = async (userId: string) =>
  (await ownerPool.query('SELECT name FROM users WHERE id = $1', [userId])).rows[0].name as string;
const nameEntries = async (churchId: string) =>
  (await auditLog(churchId)).filter((entry) => entry.action === 'user.nameChanged');

describe('changeName', () => {
  it('saves the name tidied up and records who changed it, with the one before and after', async () => {
    const result = await changeName(db, a.treasurerId, '  Lucía   Vargas  Ríos ');

    expect(result).toEqual({ ok: true, name: 'Lucía Vargas Ríos' });
    expect(await nameOf(a.treasurerId)).toBe('Lucía Vargas Ríos');
    expect(await nameEntries(a.churchId)).toEqual([
      {
        userId: a.treasurerId,
        action: 'user.nameChanged',
        entity: 'User',
        entityId: a.treasurerId,
        before: { name: 'Tesorero Iglesia A' },
        after: { name: 'Lucía Vargas Ríos' },
      },
    ]);

    const [row] = (await listAuditLog(db, a.treasurerId)).rows;
    expect(row).toMatchObject({
      who: { name: 'Lucía Vargas Ríos', role: 'TREASURER' },
      label: { sentence: 'cambió su nombre' },
      changes: [{ field: 'Nombre', before: 'Tesorero Iglesia A', after: 'Lucía Vargas Ríos' }],
    });
  });

  it('touches nothing of another church', async () => {
    await changeName(db, a.treasurerId, 'Lucía Vargas');

    expect(await nameOf(b.treasurerId)).toBe('Tesorero Iglesia B');
    expect(await nameEntries(b.churchId)).toEqual([]);
    expect((await listAuditLog(db, b.treasurerId)).rows.map((entry) => entry.action)).toEqual(['church.created']);
  });

  it('rejects an invalid name, saying which rule failed: nothing changes, nothing is recorded', async () => {
    for (const [typed, message] of [
      ['Lucía 2', 'El nombre no puede llevar números.'],
      ['   ', 'Escriba su nombre.'],
      ['a'.repeat(81), 'El nombre puede tener hasta 80 caracteres.'],
    ]) {
      expect(await changeName(db, a.treasurerId, typed)).toEqual({ ok: false, errors: [message] });
    }

    expect(await nameOf(a.treasurerId)).toBe('Tesorero Iglesia A');
    expect(await nameEntries(a.churchId)).toEqual([]);
  });

  it('records nothing when the name does not change', async () => {
    expect(await changeName(db, a.treasurerId, ' Tesorero  Iglesia A ')).toEqual({ ok: true, name: 'Tesorero Iglesia A' });
    expect(await nameEntries(a.churchId)).toEqual([]);
  });

  it('lets a pastor change their own, and leaves the others as they were', async () => {
    const { token } = await invitePastor(db, a.treasurerId, { email: 'elena@ejemplo.test' });
    const { userId } = await acceptInvitation(db, token, { name: 'Elena Prueba', password: PASSWORD });

    const result = await changeName(db, userId, 'Elena Rojas');

    expect(result.ok).toBe(true);
    expect(await nameOf(userId)).toBe('Elena Rojas');
    expect(await nameOf(a.treasurerId)).toBe('Tesorero Iglesia A');
    expect((await nameEntries(a.churchId)).map((entry) => entry.userId)).toEqual([userId]);
  });

  it('keeps each change when two arrive at once: the log chains them', async () => {
    await Promise.all([changeName(db, a.treasurerId, 'Ana Uno'), changeName(db, a.treasurerId, 'Ana Dos')]);

    const entries = (await listAuditLog(db, a.treasurerId)).rows.filter((row) => row.action === 'user.nameChanged');
    const [last, first] = entries.map((row) => row.changes[0]);
    expect(first.before).toBe('Tesorero Iglesia A');
    expect(last.before).toBe(first.after);
    expect(await nameOf(a.treasurerId)).toBe(last.after);
  });

  it('the auth API of the browser does not offer it, which would skip the rule and the audit log', async () => {
    const signIn = await auth.api.signInEmail({
      body: { email: 'tesorero-iglesia-a@ejemplo.test', password: PASSWORD },
      returnHeaders: true,
    });
    const cookie = signIn.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ');

    const response = await auth.handler(
      new Request('http://127.0.0.1:3000/api/auth/update-user', {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/json', origin: 'http://127.0.0.1:3000' },
        body: JSON.stringify({ name: 'R2D2 🤖' }),
      }),
    );

    expect(response.status).toBe(404);
    expect(await nameOf(a.treasurerId)).toBe('Tesorero Iglesia A');
  });
});
