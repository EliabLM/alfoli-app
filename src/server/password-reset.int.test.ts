import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FLAGS } from '@/domain/flag-registry';
import type { Mail } from '@/domain/password-reset';
import { ownerPool, appPool, resetDatabase } from '@/test/db';
import { auth } from './auth';
import { createChurch } from './churches';
import { createDb } from './db';
import { createFlags, FlagOffError } from './flags';
import type { Mailer } from './mailer';
import { requestPasswordReset, resetLinkUsable, resetPassword, type ResetDeps } from './password-reset';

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

const mailer: Mailer = {
  send: async (mail) => {
    sent.push(mail);
  },
};

const deps = (overrides: Partial<ResetDeps> = {}): ResetDeps => ({
  mailer,
  appUrl: APP_URL,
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
