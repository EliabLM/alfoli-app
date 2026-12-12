import type pg from 'pg';

export function assertTestDatabase(name: string): void {
  if (!name.endsWith('_test')) {
    throw new Error(`Refusing to empty database "${name}": its name does not end in _test`);
  }
}

export async function emptyTestDatabase(owner: pg.Pool): Promise<void> {
  const { rows: [{ name }] } = await owner.query<{ name: string }>('SELECT current_database() AS name');
  assertTestDatabase(name);
  const { rows } = await owner.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`,
  );
  if (rows.length === 0) return;
  await owner.query(`TRUNCATE ${rows.map((row) => `"${row.tablename}"`).join(', ')} CASCADE`);
}
