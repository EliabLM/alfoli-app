import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { groupMembers } from './process-group';

const run = promisify(execFile);
const ROOT = process.cwd();
const STATE = join(ROOT, '.verify', 'server.json');

type Result = { code: number; stdout: string; stderr: string };

async function verify(args: string[], env: Record<string, string> = {}): Promise<Result> {
  try {
    const { stdout, stderr } = await run('pnpm', ['-s', 'verify', ...args], { cwd: ROOT, env: { ...process.env, ...env }, timeout: 240_000 });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const failed = error as { code: number; stdout: string; stderr: string };
    return { code: failed.code, stdout: failed.stdout, stderr: failed.stderr };
  }
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  await new Promise((resolve) => server.close(resolve));
  return port;
}

const answers = (port: number) => fetch(`http://127.0.0.1:${port}/api/health`).then((response) => response.status, () => null);

let port: number;
const strays: ChildProcess[] = [];

beforeAll(async () => {
  await resetDatabase();
  port = await freePort();
});

afterEach(async () => {
  await verify(['down']);
  for (const child of strays.splice(0)) child.kill('SIGKILL');
});

afterAll(async () => {
  await resetDatabase();
  await Promise.all([ownerPool.end(), appPool.end()]);
});

describe('pnpm verify', () => {
  it('starts the app on its port with the test church, answers, and stops with nobody left alive', async () => {
    const up = await verify(['up', '--puerto', String(port), '--flags', 'table-download,excel-export', '--por', 'prueba-406']);

    expect(up.code, up.stderr).toBe(0);
    expect(up.stdout).toContain(`http://127.0.0.1:${port}`);
    const pid = Number(/PID (\d+)/.exec(up.stdout)?.[1]);
    expect(pid).toBeGreaterThan(1);
    expect(await answers(port)).toBe(200);
    const login = await fetch(`http://127.0.0.1:${port}/login`);
    expect(login.status).toBe(200);
    expect(groupMembers(pid)).toContain(pid);
    expect(existsSync(STATE)).toBe(true);
    const { rows: [{ id: churchId }] } = await ownerPool.query(`SELECT id FROM churches`);
    const flagRows = await asApp({ churchId }, (client) => client.query(`SELECT key FROM church_feature_flags WHERE enabled ORDER BY key`));
    expect(flagRows.rows.map((row) => row.key)).toEqual(['excel-export', 'table-download']);

    const down = await verify(['down']);

    expect(down.code, down.stderr).toBe(0);
    expect(groupMembers(pid)).toEqual([]);
    expect(await answers(port)).toBeNull();
    expect(existsSync(STATE)).toBe(false);
  }, 280_000);

  it('says there is nothing to stop when it was not started', async () => {
    const down = await verify(['down']);

    expect(down.code).toBe(0);
    expect(down.stdout).toMatch(/No hay un servidor/);
  });

  it('does not start when the port is taken: it names the process and its worktree and leaves it alone', async () => {
    const holder = spawn('node', ['-e', `require('net').createServer().listen(${port}, '127.0.0.1')`], { cwd: ROOT, stdio: 'ignore' });
    strays.push(holder);
    for (let i = 0; i < 100 && (await isFree(port)); i++) await new Promise((resolve) => setTimeout(resolve, 50));

    const up = await verify(['up', '--puerto', String(port)]);

    expect(up.code).toBe(3);
    expect(up.stderr).toContain(String(holder.pid));
    expect(up.stderr).toContain(ROOT);
    expect(() => process.kill(holder.pid!, 0)).not.toThrow();
    expect(existsSync(STATE)).toBe(false);
  });

  it('refuses a database that looks like production before touching anything', async () => {
    const owner = new URL(process.env.DATABASE_URL!);
    owner.pathname = '/alfoli_prod';

    const up = await verify(['up', '--puerto', String(port)], { DATABASE_URL: owner.toString() });

    expect(up.code).toBe(1);
    expect(up.stderr).toMatch(/parece de producción/);
    expect(up.stderr).not.toContain(owner.password);
    expect(existsSync(STATE)).toBe(false);
  });

  it('asks who turns the flags on', async () => {
    const up = await verify(['up', '--puerto', String(port), '--flags', 'table-download']);

    expect(up.code).toBe(2);
    expect(up.stderr).toMatch(/--por/);
    expect(existsSync(STATE)).toBe(false);
  });

  it('keeps the state outside git', () => {
    expect(readFileSync(join(ROOT, '.gitignore'), 'utf8')).toMatch(/^\.verify\/$/m);
  });
});

function isFree(candidate: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once('error', () => resolve(false));
    probe.listen(candidate, '127.0.0.1', () => probe.close(() => resolve(true)));
  });
}
