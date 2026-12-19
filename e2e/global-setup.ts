import pg from 'pg';
import { seedTestChurch } from '../scripts/verify/seed';
import { emptyTestDatabase } from '../src/test/reset';

export default async function globalSetup() {
  const owner = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await emptyTestDatabase(owner);
  } finally {
    await owner.end();
  }

  await seedTestChurch(process.env.DATABASE_URL_APP!);
}
