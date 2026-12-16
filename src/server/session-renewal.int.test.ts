import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { auth } from './auth';
import { createChurch } from './churches';
import { getDb } from './db';

const treasurer = { name: 'Ana Prueba', email: 'ana@ejemplo.test', password: 'clave-segura-123' };
const origin = 'http://127.0.0.1:3000';
const DAY = 24 * 60 * 60 * 1000;
const fromNow = (days: number) => new Date(Date.now() + days * DAY);

let signInCookie: string;
let cookie: string;

beforeEach(async () => {
  await resetDatabase();
  await createChurch(getDb(), { churchName: 'Iglesia Monte de Prueba', treasurer });
  const { headers } = await auth.api.signInEmail({
    body: { email: treasurer.email, password: treasurer.password },
    returnHeaders: true,
  });
  signInCookie = headers.get('set-cookie')!;
  cookie = signInCookie.split(';')[0]!;
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await Promise.all([getDb().$disconnect(), ownerPool.end(), appPool.end()]);
});

async function setSession(expiresInDays: number) {
  await getDb().session.updateMany({
    data: { createdAt: fromNow(expiresInDays - 7), updatedAt: fromNow(expiresInDays - 7), expiresAt: fromNow(expiresInDays) },
  });
  return getDb().session.findFirstOrThrow();
}

describe('reading the session', () => {
  it('does not renew it in the app', async () => {
    const before = await setSession(4);

    const session = await auth.api.getSession({ headers: new Headers({ cookie }) });

    expect(session?.user.email).toBe(treasurer.email);
    expect(await getDb().session.findFirstOrThrow()).toEqual(before);
  });

  it('does not renew it nor set a cookie through the public endpoint', async () => {
    const before = await setSession(4);

    const answer = await auth.handler(new Request(`${origin}/api/auth/get-session`, { headers: { cookie } }));

    expect(answer.status).toBe(200);
    expect(answer.headers.getSetCookie()).toEqual([]);
    expect(await getDb().session.findFirstOrThrow()).toEqual(before);
  });
});
