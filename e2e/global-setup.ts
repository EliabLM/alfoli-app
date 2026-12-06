import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { TEST_CHURCH } from './fixtures';

/** Empties the test database and registers the test church with the real script. */
export default async function globalSetup() {
  const owner = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const { rows } = await owner.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`,
    );
    await owner.query(`TRUNCATE ${rows.map((row) => `"${row.tablename}"`).join(', ')} CASCADE`);
  } finally {
    await owner.end();
  }

  const { name, treasurer } = TEST_CHURCH;
  execFileSync(
    'pnpm',
    ['-s', 'church:create', '--iglesia', name, '--nombre', treasurer.name, '--correo', treasurer.email],
    { env: { ...process.env, TREASURER_PASSWORD: treasurer.password }, stdio: 'inherit' },
  );
}
