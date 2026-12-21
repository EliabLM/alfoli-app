import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FLAGS } from '@/domain/flag-registry';
import type { Mail } from '@/domain/password-reset';
import { ownerPool, appPool, resetDatabase } from '@/test/db';
import { auth } from './auth';
import { createChurch } from './churches';
import { createDb } from './db';
import { createFlags, FlagOffError } from './flags';
import type { Mailer } from './mailer';
import {
  createResetLimits,
  requestPasswordReset,
  resetLinkUsable,
  resetPassword,
  type ResetDeps,
  type ResetLimits,
} from './password-reset';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);
const flags = createFlags(FLAGS);

const APP_URL = 'http://127.0.0.1:3000';
const treasurer = { name: 'Ana Prueba', email: 'ana@ejemplo.test', password: 'clave-segura-123' };
const NEW_PASSWORD = 'otra-clave-segura-456';

let churchId: string;
let sent: Mail[];
let tasks: (() => Promise<void>)[];
let clock: Date;
let limits: ResetLimits;

const mailer: Mailer = {
  send: async (mail) => {
    sent.push(mail);
  },
};

const deps = (overrides: Partial<ResetDeps> = {}): ResetDeps => ({
  mailer,
  appUrl: APP_URL,
  ip: '203.0.113.7',
  limits,
  defer: (task) => tasks.push(task),
  now: () => clock,
  ...overrides,
});

async function runDeferred() {
  const pending = tasks;
  tasks = [];
  for (const task of pending) await task();
}

async function askForLink(email = treasurer.email, overrides: Partial<ResetDeps> = {}) {
  const answer = await requestPasswordReset(db, email, deps(overrides));
  await runDeferred();
  return answer;
}

function tokenOf(mail: Mail): string {
  const match = mail.text.match(/\/clave-nueva\/([\w-]+)/);
  if (!match) throw new Error('the mail has no link');
  return match[1];
}

async function setStatus(status: 'PENDING' | 'WITHDRAWN') {
  const client = await ownerPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
    await client.query(`UPDATE churches SET status = $1::"ChurchStatus", withdrawn_at = CASE WHEN $1 = 'WITHDRAWN' THEN now() END`, [status]);
    await client.query('COMMIT');
  } finally {
    client.release();
  }
}

const signIn = (password: string) => auth.api.signInEmail({ body: { email: treasurer.email, password } });

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

beforeEach(async () => {
  await resetDatabase();
  ({ churchId } = await createChurch(db, { churchName: 'Iglesia Monte de Prueba', treasurer }));
  await flags.set(owner, { key: 'password-reset', enabled: true, operator: 'test' });
  sent = [];
  tasks = [];
  clock = new Date();
  limits = createResetLimits({}, () => clock.getTime());
});

describe('asking for the reset link', () => {
  it('is refused with the flag off, before anything is scheduled', async () => {
    await flags.set(owner, { key: 'password-reset', enabled: false, operator: 'test' });

    await expect(requestPasswordReset(db, treasurer.email, deps())).rejects.toBeInstanceOf(FlagOffError);
    expect(tasks).toEqual([]);
  });

  it('asks to check an email that is not one, and schedules nothing', async () => {
    const answer = await requestPasswordReset(db, 'ana@ejemplo', deps());

    expect(answer).toEqual({ ok: false, error: 'Revise el correo: le falta algo, como la @ o el final (.com, .co).' });
    expect(tasks).toEqual([]);
  });

  it('answers before the mail goes out, and then sends the link to the account', async () => {
    const answer = await requestPasswordReset(db, '  ANA@ejemplo.test ', deps());

    expect(answer).toEqual({ ok: true });
    expect(sent).toEqual([]);
    expect(tasks).toHaveLength(1);

    await runDeferred();
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(treasurer.email);
    expect(sent[0].subject).toBe('Ponga una clave nueva en Alfolí');
    expect(sent[0].text).toContain(`${APP_URL}/clave-nueva/`);
    expect(sent[0].text).toMatch(/^Hola, Ana\. /);
  });

  it('keeps only a hash of the token, never the token itself', async () => {
    await askForLink();
    const token = tokenOf(sent[0]);

    const { rows } = await ownerPool.query(`SELECT identifier, value FROM verifications`);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(token);
    expect(token.length).toBeGreaterThanOrEqual(43);
  });

  it('answers the same for an email without an account and sends nothing', async () => {
    const answer = await askForLink('nadie@ejemplo.test');

    expect(answer).toEqual({ ok: true });
    expect(sent).toEqual([]);
    expect((await ownerPool.query(`SELECT 1 FROM verifications`)).rows).toEqual([]);
  });

  it('sends nothing to a user whose church was withdrawn', async () => {
    await setStatus('WITHDRAWN');

    expect(await askForLink()).toEqual({ ok: true });
    expect(sent).toEqual([]);
    expect((await ownerPool.query(`SELECT 1 FROM verifications`)).rows).toEqual([]);
  });

  it('sends the link to a user whose church is still in review', async () => {
    await setStatus('PENDING');

    await askForLink();
    expect(sent.map((mail) => mail.to)).toEqual([treasurer.email]);
  });

  it('logs a failed send without the link and still answers the same', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const failing: Mailer = { send: async () => Promise.reject(new Error('Resend refused the mail with status 500')) };

      expect(await askForLink(treasurer.email, { mailer: failing })).toEqual({ ok: true });

      expect(errors).toHaveBeenCalledOnce();
      const line = String(errors.mock.calls[0][0]);
      expect(line).toContain('password_reset_mail_failed');
      expect(line).not.toContain('/clave-nueva/');
    } finally {
      errors.mockRestore();
    }
  });
});

describe('the reset link', () => {
  it('serves to put a new password, once', async () => {
    await askForLink();
    const token = tokenOf(sent[0]);
    expect(await resetLinkUsable(db, token, clock)).toBe(true);

    expect(await resetPassword(db, { token, next: NEW_PASSWORD, repeated: NEW_PASSWORD }, clock)).toEqual({ ok: true });

    await expect(signIn(treasurer.password)).rejects.toMatchObject({ statusCode: 401 });
    await expect(signIn(NEW_PASSWORD)).resolves.toMatchObject({ user: { email: treasurer.email } });
    expect(await resetLinkUsable(db, token, clock)).toBe(false);
    expect(await resetPassword(db, { token, next: 'tercera-clave-789', repeated: 'tercera-clave-789' }, clock)).toEqual({
      ok: false,
      unusable: true,
    });
  });

  it('closes every session of the user', async () => {
    const first = await signIn(treasurer.password);
    await signIn(treasurer.password);
    await askForLink();

    await resetPassword(db, { token: tokenOf(sent[0]), next: NEW_PASSWORD, repeated: NEW_PASSWORD }, clock);

    const { rows } = await ownerPool.query(`SELECT 1 FROM sessions`);
    expect(rows).toEqual([]);
    const session = await auth.api.getSession({ headers: new Headers({ authorization: `Bearer ${first.token}` }) });
    expect(session).toBeNull();
  });

  it('no longer serves after one hour', async () => {
    await askForLink();
    const token = tokenOf(sent[0]);
    const later = new Date(clock.getTime() + 60 * 60 * 1000);

    expect(await resetLinkUsable(db, token, later)).toBe(false);
    expect(await resetPassword(db, { token, next: NEW_PASSWORD, repeated: NEW_PASSWORD }, later)).toEqual({ ok: false, unusable: true });
    await expect(signIn(treasurer.password)).resolves.toBeTruthy();
  });

  it('no longer serves once another one is asked for, and the new one does', async () => {
    await askForLink();
    await askForLink();
    const [old, recent] = sent.map(tokenOf);

    expect(await resetLinkUsable(db, old, clock)).toBe(false);
    expect(await resetPassword(db, { token: recent, next: NEW_PASSWORD, repeated: NEW_PASSWORD }, clock)).toEqual({ ok: true });
  });

  it('does not serve with a made-up token', async () => {
    expect(await resetLinkUsable(db, 'inventado', clock)).toBe(false);
    expect(await resetPassword(db, { token: 'inventado', next: NEW_PASSWORD, repeated: NEW_PASSWORD }, clock)).toEqual({
      ok: false,
      unusable: true,
    });
  });

  it('keeps the rules of the password and leaves the link usable', async () => {
    await askForLink();
    const token = tokenOf(sent[0]);

    expect(await resetPassword(db, { token, next: 'corta', repeated: 'corta' }, clock)).toEqual({
      ok: false,
      errors: { next: 'La clave nueva debe tener al menos 8 caracteres.' },
    });
    expect(await resetLinkUsable(db, token, clock)).toBe(true);
  });

  it('no longer serves once the church is withdrawn', async () => {
    await askForLink();
    const token = tokenOf(sent[0]);
    await setStatus('WITHDRAWN');

    expect(await resetLinkUsable(db, token, clock)).toBe(false);
    expect(await resetPassword(db, { token, next: NEW_PASSWORD, repeated: NEW_PASSWORD }, clock)).toEqual({ ok: false, unusable: true });
  });

  it('is refused with the flag off', async () => {
    await askForLink();
    await flags.set(owner, { key: 'password-reset', enabled: false, operator: 'test' });

    await expect(resetPassword(db, { token: tokenOf(sent[0]), next: NEW_PASSWORD, repeated: NEW_PASSWORD }, clock)).rejects.toBeInstanceOf(
      FlagOffError,
    );
    await expect(resetLinkUsable(db, tokenOf(sent[0]), clock)).rejects.toBeInstanceOf(FlagOffError);
  });
});

describe('the attempt limit for asking the link', () => {
  const HOUR_MS = 60 * 60 * 1000;
  const spent = () => {
    const keys: string[] = [];
    const counting: ResetLimits['byEmail'] = {
      hit: (key) => {
        keys.push(key);
        return { allowed: true };
      },
    };
    return { keys, counting };
  };

  async function exhaustIp(ip: string, times = 10) {
    for (let guess = 0; guess < times; guess += 1) await askForLink(`nadie-${guess}@ejemplo.test`, { ip });
  }

  it('sends nothing on the fourth request for an email within the hour, answers the same and keeps the last link', async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) await askForLink();
    const token = tokenOf(sent[2]);

    const answer = await requestPasswordReset(db, ' ANA@ejemplo.test', deps({ ip: '198.51.100.9' }));

    expect(answer).toEqual({ ok: true });
    expect(tasks).toEqual([]);
    expect(await resetLinkUsable(db, token, clock)).toBe(true);
  });

  it('sends nothing on the eleventh request from an address within the hour, whatever the email', async () => {
    await exhaustIp('203.0.113.7', 9);
    await askForLink();
    expect(sent).toHaveLength(1);

    expect(await requestPasswordReset(db, treasurer.email, deps())).toEqual({ ok: true });
    expect(tasks).toEqual([]);

    await askForLink(treasurer.email, { ip: '198.51.100.9' });
    expect(sent).toHaveLength(2);
  });

  it('sends again once the hour is over', async () => {
    await exhaustIp('203.0.113.7');
    for (let attempt = 0; attempt < 4; attempt += 1) await askForLink(treasurer.email, { ip: '198.51.100.9' });
    expect(sent).toHaveLength(3);

    clock = new Date(clock.getTime() + HOUR_MS);
    await askForLink();

    expect(sent).toHaveLength(4);
  });

  it('does not spend the email when the address is already stopped', async () => {
    await exhaustIp('203.0.113.7');
    for (let attempt = 0; attempt < 3; attempt += 1) await askForLink();

    for (let attempt = 0; attempt < 3; attempt += 1) await askForLink(treasurer.email, { ip: '198.51.100.9' });

    expect(sent).toHaveLength(3);
  });

  it('spends the address even when the email is already stopped', async () => {
    for (let attempt = 0; attempt < 10; attempt += 1) await askForLink();

    await askForLink('nadie@ejemplo.test');
    const { keys, counting } = spent();
    await askForLink('nadie@ejemplo.test', { limits: { byEmail: counting, byIp: limits.byIp } });
    expect(keys).toEqual([]);

    await askForLink('nadie@ejemplo.test', { ip: '198.51.100.9', limits: { byEmail: counting, byIp: limits.byIp } });
    expect(keys).toHaveLength(1);
  });

  it('spends nothing for an empty or misspelled email, nor with the flag off', async () => {
    const byEmail = spent();
    const byIp = spent();
    const counting = { byEmail: byEmail.counting, byIp: byIp.counting };

    await askForLink('   ', { limits: counting });
    await askForLink('ana@ejemplo', { limits: counting });
    await flags.set(owner, { key: 'password-reset', enabled: false, operator: 'test' });
    await expect(askForLink(treasurer.email, { limits: counting })).rejects.toBeInstanceOf(FlagOffError);

    expect([...byEmail.keys, ...byIp.keys]).toEqual([]);

    await flags.set(owner, { key: 'password-reset', enabled: true, operator: 'test' });
    await askForLink(treasurer.email, { limits: counting });
    expect([byEmail.keys.length, byIp.keys]).toEqual([1, ['203.0.113.7']]);
  });

  it('counts the email by a fingerprint of fixed size, not by what was typed', async () => {
    const { keys, counting } = spent();

    await askForLink(`${'a'.repeat(5000)}@ejemplo.test`, { limits: { byEmail: counting, byIp: limits.byIp } });

    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatch(/^[0-9a-f]{64}$/);
  });

  it('takes its two maximums from the environment', async () => {
    limits = createResetLimits(
      { PASSWORD_RESET_MAX_ATTEMPTS_PER_EMAIL: '1', PASSWORD_RESET_MAX_ATTEMPTS_PER_IP: '2' },
      () => clock.getTime(),
    );
    await askForLink();
    await askForLink(treasurer.email, { ip: '198.51.100.9' });
    expect(sent).toHaveLength(1);

    await askForLink('nadie@ejemplo.test');
    const { keys, counting } = spent();
    await askForLink('otra@ejemplo.test', { limits: { byEmail: counting, byIp: limits.byIp } });
    expect(keys).toEqual([]);
  });
});
