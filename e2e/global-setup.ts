import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { PRIVACY_NOTICE_VERSION } from '../src/domain/privacy';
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

  // The test church has already accepted the privacy notice, so the other
  // specs reach the app; privacy.spec.ts registers churches of its own.
  const acceptor = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const client = await acceptor.connect();
  try {
    await client.query('BEGIN');
    const { rows: users } = await client.query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [
      treasurer.email,
    ]);
    const userId = users[0].id;
    await client.query(`SELECT set_config('app.user_id', $1, true)`, [userId]);
    const { rows: memberships } = await client.query<{ church_id: string }>(
      `SELECT church_id FROM memberships WHERE user_id = $1`,
      [userId],
    );
    const churchId = memberships[0].church_id;
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
    await client.query(
      `INSERT INTO privacy_acceptances (id, church_id, user_id, notice_version) VALUES ($1, $2, $3, $4)`,
      [randomUUID(), churchId, userId, PRIVACY_NOTICE_VERSION],
    );
    await client.query('COMMIT');
  } finally {
    client.release();
    await acceptor.end();
  }
}
