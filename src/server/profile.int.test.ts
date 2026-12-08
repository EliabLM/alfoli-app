import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church, type Church } from '@/test/church';
import { auth } from './auth';
import { getDb } from './db';
import { changePassword } from './profile';
import { acceptInvitation, invitePastor, listAuditLog } from './treasury';

/** The change of password from Perfil (spec #79, stories 11 to 13 and 22). */
const db = getDb();

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const OLD = 'clave-segura-123';
const NEW = 'clave-nueva-456';

type Person = { userId: string; email: string };

let a: Church;
let b: Church;
let treasurer: Person;

beforeEach(async () => {
  await resetDatabase();
  a = await church(db, 'Iglesia A');
  b = await church(db, 'Iglesia B');
  treasurer = { userId: a.treasurerId, email: 'tesorero-iglesia-a@ejemplo.test' };
});

/** The Cookie header a browser would send back after these Set-Cookie headers. */
const cookiesOf = (headers: Headers) =>
  new Headers({ cookie: headers.getSetCookie().map((cookie) => cookie.split(';')[0]).join('; ') });

/** One device signed in: the headers of its requests. */
async function device(email: string, password = OLD): Promise<Headers> {
  const { headers } = await auth.api.signInEmail({ body: { email, password }, returnHeaders: true });
  return cookiesOf(headers);
}

const isOpen = async (headers: Headers) => (await auth.api.getSession({ headers })) !== null;
const canSignIn = (email: string, password: string) =>
  auth.api.signInEmail({ body: { email, password } }).then(
    () => true,
    () => false,
  );
const change = (person: Person, headers: Headers, current = OLD, next = NEW, repeated = next) =>
  changePassword(db, { userId: person.userId, headers }, { current, next, repeated });
const passwordEntries = async (churchId: string) =>
  (await auditLog(churchId)).filter((entry) => entry.action === 'user.passwordChanged');

describe('changePassword', () => {
  it('changes it when the current one is right: only the new one signs in', async () => {
    const result = await change(treasurer, await device(treasurer.email));

    expect(result.ok).toBe(true);
    expect(await canSignIn(treasurer.email, NEW)).toBe(true);
    expect(await canSignIn(treasurer.email, OLD)).toBe(false);
  });

  it('closes the other sessions of the user and keeps this one open', async () => {
    const here = await device(treasurer.email);
    const elsewhere = await device(treasurer.email);

    const result = await change(treasurer, here);

    if (!result.ok) throw new Error('the change was rejected');
    // Better Auth hands this device a session of its own again.
    expect(await isOpen(cookiesOf(result.headers))).toBe(true);
    expect(await isOpen(elsewhere)).toBe(false);
    const { rows } = await ownerPool.query('SELECT count(*)::int AS open FROM sessions WHERE user_id = $1', [treasurer.userId]);
    expect(rows[0].open).toBe(1);
  });

  it('records who changed it, without any datum of the password', async () => {
    await change(treasurer, await device(treasurer.email));

    expect(await passwordEntries(a.churchId)).toEqual([
      { userId: a.treasurerId, action: 'user.passwordChanged', entity: 'User', entityId: a.treasurerId, before: null, after: null },
    ]);
    expect(await passwordEntries(b.churchId)).toEqual([]);

    const [row] = (await listAuditLog(db, a.treasurerId)).rows;
    expect(row).toMatchObject({
      who: { name: 'Tesorero Iglesia A', role: 'TREASURER' },
      what: 'Tesorero Iglesia A',
      label: { sentence: 'cambió su clave' },
      changes: [],
    });
    expect((await listAuditLog(db, b.treasurerId)).rows.map((entry) => entry.action)).toEqual(['church.created']);
  });

  it('rejects a wrong current password: nothing changes, nothing is recorded', async () => {
    const here = await device(treasurer.email);
    const elsewhere = await device(treasurer.email);

    for (const wrong of ['otra-clave-999', 'x'.repeat(200)]) {
      expect(await change(treasurer, here, wrong)).toEqual({
        ok: false,
        errors: { current: 'La clave actual no es correcta.' },
      });
    }

    expect(await canSignIn(treasurer.email, OLD)).toBe(true);
    expect(await isOpen(here)).toBe(true);
    expect(await isOpen(elsewhere)).toBe(true);
    expect(await passwordEntries(a.churchId)).toEqual([]);
  });

  it('rejects what the rule rejects, before asking for anything else', async () => {
    const result = await change(treasurer, await device(treasurer.email), OLD, 'corta', 'corto');

    expect(result).toEqual({
      ok: false,
      errors: {
        next: 'La clave nueva debe tener al menos 8 caracteres.',
        repeated: 'Las dos claves nuevas no son iguales.',
      },
    });
    expect(await canSignIn(treasurer.email, OLD)).toBe(true);
    expect(await passwordEntries(a.churchId)).toEqual([]);
  });

  it('takes a new password equal to the current one', async () => {
    const result = await change(treasurer, await device(treasurer.email), OLD, OLD);

    expect(result.ok).toBe(true);
    expect(await passwordEntries(a.churchId)).toHaveLength(1);
  });

  it('lets a pastor change their own', async () => {
    const email = 'elena@ejemplo.test';
    const { token } = await invitePastor(db, a.treasurerId, { email });
    const { userId } = await acceptInvitation(db, token, { name: 'Elena Prueba', password: OLD });

    const result = await change({ userId, email }, await device(email));

    expect(result.ok).toBe(true);
    expect(await canSignIn(email, NEW)).toBe(true);
    expect((await passwordEntries(a.churchId)).map((entry) => entry.userId)).toEqual([userId]);
    const { rows } = await asApp({ churchId: a.churchId }, (client) =>
      client.query('SELECT role FROM memberships WHERE user_id = $1', [userId]),
    );
    expect(rows).toEqual([{ role: 'PASTOR' }]);
  });

  it('is not offered by the auth API of the browser, which would skip the audit log', async () => {
    const headers = await device(treasurer.email);
    headers.set('content-type', 'application/json');
    headers.set('origin', 'http://127.0.0.1:3000');

    const response = await auth.handler(
      new Request('http://127.0.0.1:3000/api/auth/change-password', {
        method: 'POST',
        headers,
        body: JSON.stringify({ currentPassword: OLD, newPassword: NEW }),
      }),
    );

    expect(response.status).toBe(404);
    expect(await canSignIn(treasurer.email, OLD)).toBe(true);
  });
});
