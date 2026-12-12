import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { findChurchOfUser } from '../src/server/churches';
import { createDb } from '../src/server/db';
import { acceptPrivacyNotice } from '../src/server/privacy';
import { emptyTestDatabase } from '../src/test/reset';
import { TEST_CHURCH } from './fixtures';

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

  const db = createDb(process.env.DATABASE_URL_APP!);
  try {
    const user = await db.user.findUniqueOrThrow({ where: { email: treasurer.email }, select: { id: true } });
    const church = await findChurchOfUser(db, user.id);
    await acceptPrivacyNotice(db, { churchId: church!.id, userId: user.id });
  } finally {
    await db.$disconnect();
  }
}
