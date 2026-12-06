import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { emptyTestDatabase } from '../src/test/reset';
import { TEST_CHURCH } from './fixtures';

/**
 * Empties the test database (only if its name ends in _test) and registers
 * the test church with the real onboarding script.
 */
export default async function globalSetup() {
  const owner = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await emptyTestDatabase(owner);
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
