import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, insertChurch, ownerPool, resetDatabase } from '@/test/db';

const GLOBAL_TABLES = ['users', 'sessions', 'accounts', 'verifications', '_prisma_migrations', 'feature_flags', 'system_audit_logs'];
const CHURCH_TABLES = [
  'churches',
  'memberships',
  'funds',
  'ministries',
  'line_items',
  'entries',
  'audit_logs',
  'reconciliations',
  'reconciliation_attendees',
  'invitations',
  'money_accounts',
  'reconciliation_real_money',
  'fund_entries',
  'distribution_lines',
  'distribution_parts',
  'submissions',
  'church_feature_flags',
];

afterAll(async () => {
  await Promise.all([ownerPool.end(), appPool.end()]);
});

describe('the role the app connects with', () => {
  it('owns no table and cannot skip row level security', async () => {
    const { rows } = await appPool.query<{ owned: number; rolsuper: boolean; rolbypassrls: boolean }>(`
      SELECT (SELECT count(*)::int FROM pg_tables WHERE schemaname = 'public' AND tableowner = current_user) AS owned,
             rolsuper, rolbypassrls
      FROM pg_roles WHERE rolname = current_user`);

    expect(rows).toEqual([{ owned: 0, rolsuper: false, rolbypassrls: false }]);
  });

  it('cannot read or change the migration history', async () => {
    const { rows } = await appPool.query<{ privileges: string[] }>(`
      SELECT array_remove(ARRAY[
        CASE WHEN has_table_privilege('_prisma_migrations', 'SELECT') THEN 'SELECT' END,
        CASE WHEN has_table_privilege('_prisma_migrations', 'INSERT') THEN 'INSERT' END,
        CASE WHEN has_table_privilege('_prisma_migrations', 'UPDATE') THEN 'UPDATE' END,
        CASE WHEN has_table_privilege('_prisma_migrations', 'DELETE') THEN 'DELETE' END,
        CASE WHEN has_table_privilege('_prisma_migrations', 'TRUNCATE') THEN 'TRUNCATE' END
      ], NULL) AS privileges`);

    expect(rows).toEqual([{ privileges: [] }]);
  });
});

describe('every church table', () => {
  it('has church_id and forced row level security', async () => {
    const { rows } = await ownerPool.query<{ table: string; forced: boolean; hasChurchId: boolean }>(`
      SELECT c.relname AS table,
             c.relrowsecurity AND c.relforcerowsecurity AS forced,
             c.relname = 'churches' OR EXISTS (
               SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = c.relname AND column_name = 'church_id'
             ) AS "hasChurchId"
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> ALL($1)
      ORDER BY c.relname`, [GLOBAL_TABLES]);

    expect(rows.map((row) => row.table)).toEqual(expect.arrayContaining(CHURCH_TABLES));
    expect(rows.filter((row) => !row.forced || !row.hasChurchId)).toEqual([]);
  });
});

describe('with two churches', () => {
  let a: { churchId: string; userId: string };
  let b: { churchId: string; userId: string };

  beforeEach(async () => {
    await resetDatabase();
    a = await insertChurch('A');
    b = await insertChurch('B');
  });

  it('sees only its own rows even if the query does not filter by church', async () => {
    const seen = await asApp({ churchId: a.churchId }, async (client) => ({
      churches: (await client.query('SELECT name FROM churches')).rows,
      memberships: (await client.query('SELECT user_id FROM memberships')).rows,
      funds: (await client.query('SELECT name FROM funds')).rows,
      ministries: (await client.query('SELECT name FROM ministries')).rows,
      lineItems: (await client.query('SELECT name FROM line_items')).rows,
      entries: (await client.query('SELECT concept FROM entries')).rows,
      auditLogs: (await client.query('SELECT action FROM audit_logs')).rows,
      accounts: (await client.query('SELECT name FROM money_accounts ORDER BY name')).rows,
    }));

    expect(seen).toEqual({
      churches: [{ name: 'A' }],
      memberships: [{ user_id: a.userId }],
      funds: [{ name: 'Fondo A' }],
      ministries: [{ name: 'Ministerio A' }],
      lineItems: [{ name: 'Rubro A' }],
      entries: [{ concept: 'Ingreso A' }],
      auditLogs: [{ action: 'test.A' }],
      accounts: [{ name: 'Efectivo A' }, { name: 'Nequi A' }],
    });
  });

  it('cannot insert rows for the other church', async () => {
    const insert = asApp({ churchId: a.churchId }, (client) =>
      client.query(`INSERT INTO funds (id, church_id, name) VALUES ($1, $2, 'Intruso')`, [randomUUID(), b.churchId]),
    );

    await expect(insert).rejects.toThrow(/row-level security/);
  });

  it('does not update or delete rows of the other church', async () => {
    const changed = await asApp({ churchId: a.churchId }, async (client) => ({
      updated: (await client.query(`UPDATE funds SET name = 'Cambiado'`)).rowCount,
      deleted: (await client.query(`DELETE FROM ministries WHERE church_id = $1`, [b.churchId])).rowCount,
    }));
    const fundsOfB = await asApp({ churchId: b.churchId }, async (client) => (await client.query('SELECT name FROM funds')).rows);

    expect(changed).toEqual({ updated: 1, deleted: 0 });
    expect(fundsOfB).toEqual([{ name: 'Fondo B' }]);
  });

  it('sees nothing without a church in context', async () => {
    const counts = await asApp({}, async (client) => {
      const result = await client.query<{ total: number }>(`
        SELECT (SELECT count(*) FROM churches) + (SELECT count(*) FROM memberships)
             + (SELECT count(*) FROM funds) + (SELECT count(*) FROM ministries) + (SELECT count(*) FROM line_items)
             + (SELECT count(*) FROM entries) + (SELECT count(*) FROM audit_logs)
             + (SELECT count(*) FROM money_accounts) AS total`);
      return Number(result.rows[0].total);
    });

    expect(counts).toBe(0);
  });

  it('lets a signed-in user find only their own memberships before choosing a church', async () => {
    const memberships = await asApp({ userId: a.userId }, async (client) =>
      (await client.query('SELECT church_id FROM memberships')).rows,
    );

    expect(memberships).toEqual([{ church_id: a.churchId }]);
  });
});

describe('the audit log', () => {
  let a: { churchId: string; userId: string };

  beforeEach(async () => {
    await resetDatabase();
    a = await insertChurch('A');
  });

  it('only grows: the app role can add and read entries but not change or delete them', async () => {
    const privileges = await appPool.query<{ privileges: string[] }>(`
      SELECT array_remove(ARRAY[
        CASE WHEN has_table_privilege('audit_logs', 'SELECT') THEN 'SELECT' END,
        CASE WHEN has_table_privilege('audit_logs', 'INSERT') THEN 'INSERT' END,
        CASE WHEN has_table_privilege('audit_logs', 'UPDATE') THEN 'UPDATE' END,
        CASE WHEN has_table_privilege('audit_logs', 'DELETE') THEN 'DELETE' END,
        CASE WHEN has_table_privilege('audit_logs', 'TRUNCATE') THEN 'TRUNCATE' END
      ], NULL) AS privileges`);
    expect(privileges.rows).toEqual([{ privileges: ['SELECT', 'INSERT'] }]);

    const update = asApp({ churchId: a.churchId }, (client) => client.query(`UPDATE audit_logs SET action = 'otra'`));
    await expect(update).rejects.toThrow(/permission denied/);
    const remove = asApp({ churchId: a.churchId }, (client) => client.query('DELETE FROM audit_logs'));
    await expect(remove).rejects.toThrow(/permission denied/);

    const left = await asApp({ churchId: a.churchId }, async (client) => (await client.query('SELECT action FROM audit_logs')).rows);
    expect(left).toEqual([{ action: 'test.A' }]);
  });
});

describe('the Diezmo de diezmos', () => {
  it('is at most one fund per church, recognised by its kind', async () => {
    await resetDatabase();
    const a = await insertChurch('A');
    const insertTitheOfTithes = (name: string) =>
      asApp({ churchId: a.churchId }, (client) =>
        client.query(`INSERT INTO funds (id, church_id, name, kind) VALUES ($1, $2, $3, 'TITHE_OF_TITHES')`, [
          randomUUID(),
          a.churchId,
          name,
        ]),
      );

    await insertTitheOfTithes('Diezmo de diezmos');

    await expect(insertTitheOfTithes('Otro diezmo de diezmos')).rejects.toThrow(/duplicate key/);
  });
});
