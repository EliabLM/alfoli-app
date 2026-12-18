import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';

afterAll(async () => {
  await Promise.all([ownerPool.end(), appPool.end()]);
});

beforeEach(resetDatabase);

describe('the general value of a flag', () => {
  it('is read by the app role and written only by the owner', async () => {
    await ownerPool.query(`INSERT INTO feature_flags (key, enabled) VALUES ('some-flag', true)`);

    const { rows } = await appPool.query(`SELECT key, enabled FROM feature_flags`);
    expect(rows).toEqual([{ key: 'some-flag', enabled: true }]);
    await expect(appPool.query(`INSERT INTO feature_flags (key, enabled) VALUES ('other', true)`)).rejects.toThrow(
      /permission denied/,
    );
    await expect(appPool.query(`UPDATE feature_flags SET enabled = false`)).rejects.toThrow(/permission denied/);
    await expect(appPool.query(`DELETE FROM feature_flags`)).rejects.toThrow(/permission denied/);
    expect((await appPool.query(`SELECT enabled FROM feature_flags`)).rows).toEqual([{ enabled: true }]);
  });

  it('has forced row level security, so no role skips it by owning the table', async () => {
    const { rows } = await ownerPool.query(
      `SELECT relname, relrowsecurity AND relforcerowsecurity AS forced FROM pg_class
       WHERE relname IN ('feature_flags', 'church_feature_flags', 'system_audit_logs') ORDER BY relname`,
    );
    expect(rows).toEqual([
      { relname: 'church_feature_flags', forced: true },
      { relname: 'feature_flags', forced: true },
      { relname: 'system_audit_logs', forced: true },
    ]);
  });

  it('refuses a key that is not written in lower case with hyphens', async () => {
    await expect(ownerPool.query(`INSERT INTO feature_flags (key, enabled) VALUES ('Some Flag', true)`)).rejects.toThrow(
      /feature_flags_key_format/,
    );
  });
});

describe('the system audit log', () => {
  it('is written by the owner and invisible to the app role', async () => {
    await ownerPool.query(
      `INSERT INTO system_audit_logs (id, action, entity, entity_id, operator) VALUES ($1, 'flag.enabled', 'Flag', 'some-flag', 'ops')`,
      [randomUUID()],
    );

    expect((await ownerPool.query(`SELECT action, operator FROM system_audit_logs`)).rows).toEqual([
      { action: 'flag.enabled', operator: 'ops' },
    ]);
    await expect(appPool.query(`SELECT * FROM system_audit_logs`)).rejects.toThrow(/permission denied/);
    await expect(
      appPool.query(
        `INSERT INTO system_audit_logs (id, action, entity, entity_id, operator) VALUES ($1, 'x', 'Flag', 'y', 'z')`,
        [randomUUID()],
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it('numbers its rows in the order they were written', async () => {
    for (const action of ['first', 'second']) {
      await ownerPool.query(
        `INSERT INTO system_audit_logs (id, action, entity, entity_id, operator) VALUES ($1, $2, 'Flag', 'k', 'ops')`,
        [randomUUID(), action],
      );
    }
    const { rows } = await ownerPool.query(`SELECT action FROM system_audit_logs ORDER BY seq`);
    expect(rows.map((row) => row.action)).toEqual(['first', 'second']);
  });
});

describe('the migration', () => {
  it('only adds: it changes none of the tables the previous version uses', () => {
    const sql = readFileSync('prisma/migrations/20261225000000_feature_flags/migration.sql', 'utf8').replace(/^--.*$/gm, '');
    const statements = sql.split(';').map((statement) => statement.trim());

    expect(statements.filter((statement) => /^(DROP|TRUNCATE|DELETE|UPDATE|INSERT)\b/i.test(statement))).toEqual([]);
    const alters = statements.filter((statement) => /^ALTER TABLE/i.test(statement));
    expect(alters.filter((statement) => !/^ALTER TABLE "(feature_flags|church_feature_flags|system_audit_logs)"/.test(statement))).toEqual(
      [],
    );
  });
});
