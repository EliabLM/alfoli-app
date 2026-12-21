import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import pg from 'pg';
import { seedTestChurch } from '../scripts/verify/seed';
import { emptyTestDatabase } from '../src/test/reset';
import { MAIL_LOG } from './mail-log';

export default async function globalSetup() {
  mkdirSync(dirname(MAIL_LOG), { recursive: true });
  const owner = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await emptyTestDatabase(owner);
  } finally {
    await owner.end();
  }

  await seedTestChurch(process.env.DATABASE_URL_APP!);
}
