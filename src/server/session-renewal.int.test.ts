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

function renew(headers: Record<string, string> = { cookie }) {
  return auth.handler(new Request(`${origin}/api/auth/renew-session`, { method: 'POST', headers: { origin, ...headers } }));
}

const attributesOf = (setCookie: string) =>
  setCookie
    .split(';')
    .map((part) => part.trim().toLowerCase())
    .filter((part) => !part.startsWith('expires='))
    .sort();

describe('renewing the session', () => {
  it('gives a session that is due 7 more days, in the database and in the cookie of the sign-in', async () => {
    await setSession(4);

    const answer = await renew();

    expect(answer.status).toBe(200);
    const { expiresAt } = await getDb().session.findFirstOrThrow();
    expect((expiresAt.getTime() - Date.now()) / DAY).toBeCloseTo(7, 2);
    const cookies = answer.headers.getSetCookie();
    expect(cookies).toHaveLength(1);
    expect(attributesOf(cookies[0]!)).toEqual(attributesOf(signInCookie));
  });

  it('refuses without a session cookie', async () => {
    const answer = await renew({});

    expect(answer.status).toBe(401);
    expect(answer.headers.getSetCookie()).toEqual([]);
  });

  it('refuses an expired session and leaves it expired', async () => {
    const before = await setSession(-1);

    const answer = await renew();

    expect(answer.status).toBe(401);
    expect(answer.headers.getSetCookie()).toEqual([]);
    expect(await getDb().session.findMany()).toEqual([before]);
  });

  it('refuses a session that was signed out', async () => {
    await auth.api.signOut({ headers: new Headers({ cookie }) });

    const answer = await renew();

    expect(answer.status).toBe(401);
    expect(answer.headers.getSetCookie()).toEqual([]);
    expect(await getDb().session.count()).toBe(0);
  });
});

const maxAgeOf = (setCookie: string) => Number(/max-age=(\d+)/i.exec(setCookie)?.[1]);

describe('the cookie follows the database', () => {
  it.each([
    ['the answer of the renewal was lost', 7],
    ['a page renewed the row before this fix', 6.5],
    ['it is not due yet', 6.2],
  ])('sends the time the row has left when %s', async (_case, days) => {
    const before = await setSession(days);

    const answer = await renew();

    expect(answer.status).toBe(200);
    expect(await getDb().session.findFirstOrThrow()).toEqual(before);
    const cookies = answer.headers.getSetCookie();
    expect(cookies).toHaveLength(1);
    expect(cookies[0]!.split(';')[0]).toBe(cookie);
    expect(Math.abs(maxAgeOf(cookies[0]!) - days * 24 * 60 * 60)).toBeLessThan(30);
  });
});

async function afterTheRead(change: () => Promise<unknown>) {
  const { internalAdapter } = await auth.$context;
  const read = internalAdapter.findSession;
  vi.spyOn(internalAdapter, 'findSession').mockImplementationOnce(async (token) => {
    const found = await read(token);
    await change();
    return found;
  });
}

describe('a renewal that is already running', () => {
  it('does not revive a session that was signed out after it was read', async () => {
    await setSession(4);
    await afterTheRead(() => auth.api.signOut({ headers: new Headers({ cookie }) }));

    const answer = await renew();

    expect(answer.status).toBe(401);
    expect(answer.headers.getSetCookie()).toEqual([]);
    expect(await getDb().session.count()).toBe(0);
  });

  it('does not revive a session that expired after it was read', async () => {
    await setSession(4);
    let expired: unknown;
    await afterTheRead(async () => {
      expired = await setSession(-0.001);
    });

    const answer = await renew();

    expect(answer.status).toBe(401);
    expect(answer.headers.getSetCookie()).toEqual([]);
    expect(await getDb().session.findMany()).toEqual([expired]);
  });
});

describe('two tabs at once', () => {
  it('renew the row once, and both leave with the cookie of that renewal', async () => {
    await setSession(4);
    let other: Response | undefined;
    let renewed: unknown;
    await afterTheRead(async () => {
      other = await renew();
      renewed = await getDb().session.findFirstOrThrow();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    const answer = await renew();

    expect(await getDb().session.findMany()).toEqual([renewed]);
    for (const each of [other!, answer]) {
      expect(each.status).toBe(200);
      const cookies = each.headers.getSetCookie();
      expect(cookies).toHaveLength(1);
      expect(cookies[0]!.split(';')[0]).toBe(cookie);
      expect(Math.abs(maxAgeOf(cookies[0]!) - 7 * 24 * 60 * 60)).toBeLessThan(5);
    }
  });
});
