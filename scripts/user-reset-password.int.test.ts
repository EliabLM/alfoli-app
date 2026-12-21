import { spawnSync } from 'node:child_process';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createChurch } from '@/server/churches';
import { createDb } from '@/server/db';
import { flags } from '@/server/flags';
import { resetLinkUsable } from '@/server/password-reset';
import { appPool, ownerPool, resetDatabase } from '@/test/db';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);
const USAGE = 'Uso: pnpm user:reset-password --correo <correo> --por <quién>';
const APP_URL = 'https://alfoli.ejemplo.test';
const treasurer = { name: 'Ana Prueba', email: 'ana@ejemplo.test', password: 'clave-segura-123' };

function run(args: string[], env: Record<string, string | undefined> = {}) {
  const done = spawnSync('node_modules/.bin/tsx', ['--tsconfig', 'tsconfig.json', 'scripts/user-reset-password.ts', ...args], {
    env: { ...process.env, BETTER_AUTH_URL: APP_URL, ...env },
    encoding: 'utf8',
  });
  return { code: done.status, out: done.stdout, err: done.stderr };
}

const ask = (email = treasurer.email, env?: Record<string, string | undefined>) => run(['--correo', email, '--por', 'ops-prueba'], env);

const count = async (table: 'verifications' | 'system_audit_logs') =>
  (await ownerPool.query(`SELECT count(*)::int AS total FROM ${table} ${table === 'verifications' ? '' : "WHERE action = 'user.resetLinkIssued'"}`)).rows[0].total;

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

beforeEach(async () => {
  await resetDatabase();
  await createChurch(db, { churchName: 'Iglesia Monte de Prueba', treasurer });
  await flags.set(owner, { key: 'password-reset', enabled: true, operator: 'test' });
});

describe('the command user:reset-password', () => {
  it.each([
    ['--correo', ['--por', 'ops-prueba']],
    ['--por', ['--correo', treasurer.email]],
    ['--por with only spaces', ['--correo', treasurer.email, '--por', '  ']],
    ['the value of --por', ['--correo', treasurer.email, '--por']],
  ])('shows the usage and ends with error without %s', async (_missing, args) => {
    const { code, out, err } = run(args);

    expect(code).toBe(2);
    expect(err).toContain(USAGE);
    expect(out).toBe('');
    expect(await count('verifications')).toBe(0);
  });

  it('prints a usable link on the address of the app, with how long it serves and how to hand it out', async () => {
    const { code, out, err } = ask();

    expect(code).toBe(0);
    expect(err).toBe('');
    const [, token] = out.match(new RegExp(`^${APP_URL}/clave-nueva/([\\w-]+)$`, 'm'))!;
    expect(await resetLinkUsable(db, token, new Date())).toBe(true);
    expect(out).toMatch(/Sirve una sola vez y vence el .+ \(hora de Colombia\)\. El enlace anterior ya no sirve\./);
    expect(out).toContain('Entréguelo solo a la persona dueña de ese correo, por un canal seguro.');
  });

  it('warns that the screen does not open with the flag off, and prints the link', async () => {
    await flags.set(owner, { key: 'password-reset', enabled: false, operator: 'test' });

    const { code, out, err } = ask();

    expect(code).toBe(0);
    expect(out).toContain(`${APP_URL}/clave-nueva/`);
    expect(err).toContain(
      'Aviso: el flag password-reset está apagado, así que la pantalla del enlace no abrirá hasta encenderlo: pnpm flags on password-reset --por <quién>',
    );
  });

  it.each([
    ['an unknown email', 'nadie@ejemplo.test', {}, 1, 'No hay una cuenta con el correo nadie@ejemplo.test. No se generó ningún enlace.'],
    ['a missing address of the app', treasurer.email, { BETTER_AUTH_URL: '' }, 2, 'Falta BETTER_AUTH_URL'],
    ['a missing owner database', treasurer.email, { DATABASE_URL: '' }, 2, 'Falta DATABASE_URL'],
  ])('says why and generates nothing with %s', async (_case, email, env, expected, message) => {
    const { code, out, err } = ask(email, env);

    expect(code).toBe(expected);
    expect(err).toContain(message);
    expect(out).toBe('');
    expect(await count('verifications')).toBe(0);
    expect(await count('system_audit_logs')).toBe(0);
  });

  it('says why and generates nothing for a withdrawn church', async () => {
    await ownerPool.query(`
      ALTER TABLE churches NO FORCE ROW LEVEL SECURITY;
      UPDATE churches SET status = 'WITHDRAWN', withdrawn_at = now();
      ALTER TABLE churches FORCE ROW LEVEL SECURITY;
    `);

    const { code, out, err } = ask();

    expect(code).toBe(1);
    expect(err).toContain(`La iglesia de ${treasurer.email} está retirada. No se generó ningún enlace.`);
    expect(out).toBe('');
    expect(await count('verifications')).toBe(0);
  });
});
