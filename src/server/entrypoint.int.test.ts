import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const run = promisify(execFile);
const SCRATCH = 'alfoli_entrypoint_test';

function scratchUrl(): string {
  const url = new URL(process.env.DATABASE_URL!);
  url.pathname = `/${SCRATCH}`;
  return url.toString();
}

const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });

beforeAll(async () => {
  await admin.query(`DROP DATABASE IF EXISTS ${SCRATCH} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${SCRATCH}`);
});

afterAll(async () => {
  await admin.query(`DROP DATABASE IF EXISTS ${SCRATCH} WITH (FORCE)`);
  await admin.end();
});

describe('docker-entrypoint.sh', () => {
  it('fails without DATABASE_URL and does not start the app', async () => {
    const env = { ...process.env, DATABASE_URL: '' };
    await expect(run('sh', ['scripts/docker-entrypoint.sh', 'echo', 'started'], { env })).rejects.toMatchObject({
      code: 1,
    });
  });

  it('applies the migrations to an empty database, then starts the app', async () => {
    const env = { ...process.env, DATABASE_URL: scratchUrl() };
    const { stdout } = await run('sh', ['scripts/docker-entrypoint.sh', 'echo', 'started'], { env });

    expect(stdout).toContain('started');
    const db = new pg.Pool({ connectionString: scratchUrl(), max: 1 });
    try {
      const tables = await db.query(`SELECT to_regclass('public.churches') AS churches, to_regclass('public.users') AS users`);
      expect(tables.rows[0].churches).not.toBeNull();
      const applied = await db.query(`SELECT count(*)::int AS total FROM _prisma_migrations WHERE finished_at IS NOT NULL`);
      expect(applied.rows[0].total).toBeGreaterThan(0);
    } finally {
      await db.end();
    }
  });

  it('does not pass the owner DATABASE_URL on to the app it starts', async () => {
    const env = { ...process.env, DATABASE_URL: scratchUrl() };
    const { stdout } = await run('sh', ['scripts/docker-entrypoint.sh', 'sh', '-c', 'echo "${DATABASE_URL:-unset}"'], { env });

    expect(stdout.trim().split('\n').pop()).toBe('unset');
  });

  it('does not start the app when a migration cannot be applied', async () => {
    const env = { ...process.env, DATABASE_URL: 'postgresql://nobody:nothing@127.0.0.1:1/none' };
    const failure = await run('sh', ['scripts/docker-entrypoint.sh', 'echo', 'started'], { env }).catch((error) => error);
    expect(failure).toBeInstanceOf(Error);
    expect(failure.stdout).not.toContain('started');
  });
});
