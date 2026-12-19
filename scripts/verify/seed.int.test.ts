import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_CHURCH } from '../../e2e/fixtures';
import { createDb } from '@/server/db';
import { FlagChangeError, flags } from '@/server/flags';
import { acceptedPrivacyVersion } from '@/server/privacy';
import { appPool, asApp, insertChurch, ownerPool, resetDatabase } from '@/test/db';
import { enableChurchFlags, seedTestChurch } from './seed';

const appUrl = process.env.DATABASE_URL_APP!;
const ownerUrl = process.env.DATABASE_URL!;
const db = createDb(appUrl);
const owner = createDb(ownerUrl);

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

beforeEach(resetDatabase);

const count = async (sql: string, params: unknown[] = []) => (await ownerPool.query(sql, params)).rows[0].n as number;
const enabledKeys = async (churchId: string) => (await flags.list(owner, { churchId })).filter((flag) => flag.enabled).map((flag) => flag.key).sort();

describe('seedTestChurch', () => {
  it('creates the test church with its treasurer, who already accepted the privacy notice', async () => {
    const { churchId, treasurerId, pastorId } = await seedTestChurch(appUrl);

    expect(pastorId).toBeNull();
    const { rows } = await ownerPool.query(`SELECT name, status::text AS status FROM churches WHERE id = $1`, [churchId]);
    expect(rows).toEqual([{ name: TEST_CHURCH.name, status: 'ACTIVE' }]);
    const user = await ownerPool.query(`SELECT id FROM users WHERE email = $1`, [TEST_CHURCH.treasurer.email]);
    expect(user.rows).toEqual([{ id: treasurerId }]);
    expect(await acceptedPrivacyVersion(db, churchId, treasurerId)).not.toBeNull();
  });

  it('is safe to run again: it finds the same church and creates nothing new', async () => {
    const first = await seedTestChurch(appUrl, { withPastor: true });
    const second = await seedTestChurch(appUrl, { withPastor: true });

    expect(second).toEqual(first);
    expect(await count(`SELECT count(*)::int AS n FROM churches`)).toBe(1);
    expect(await count(`SELECT count(*)::int AS n FROM users WHERE email = ANY($1)`, [[TEST_CHURCH.treasurer.email, TEST_CHURCH.pastor.email]])).toBe(2);
  });

  it('adds the pastor of the test church, who only reads', async () => {
    const { churchId, pastorId } = await seedTestChurch(appUrl, { withPastor: true });

    const roles = await asApp({ churchId }, (client) => client.query(`SELECT role::text AS role FROM memberships WHERE user_id = $1`, [pastorId]));
    expect(roles.rows).toEqual([{ role: 'PASTOR' }]);
    const user = await ownerPool.query(`SELECT email, name FROM users WHERE id = $1`, [pastorId]);
    expect(user.rows).toEqual([{ email: TEST_CHURCH.pastor.email, name: TEST_CHURCH.pastor.name }]);
  });

  it('adds the pastor later to a church that already existed without one', async () => {
    const first = await seedTestChurch(appUrl);
    const second = await seedTestChurch(appUrl, { withPastor: true });

    expect(second.churchId).toBe(first.churchId);
    expect(second.pastorId).not.toBeNull();
  });
});

describe('seedTestChurch with another church', () => {
  it('seeds that church with its own treasurer and pastor, apart from the test church', async () => {
    const own = {
      name: 'Iglesia Propia a',
      treasurer: { name: 'Marta Propia', email: 'tesorero-propio@ejemplo.test', password: 'clave-segura-123' },
      pastor: { name: 'Pablo Propio', email: 'pastor-propio@ejemplo.test', password: 'clave-del-pastor-1' },
    };
    const base = await seedTestChurch(appUrl, { withPastor: true });

    const mine = await seedTestChurch(appUrl, { withPastor: true, church: own });

    expect(mine.churchId).not.toBe(base.churchId);
    const { rows } = await ownerPool.query(`SELECT name FROM churches WHERE id = $1`, [mine.churchId]);
    expect(rows).toEqual([{ name: own.name }]);
    const roles = await asApp({ churchId: mine.churchId }, (client) => client.query(`SELECT user_id, role::text AS role FROM memberships ORDER BY role`));
    expect(roles.rows).toEqual([
      { user_id: mine.pastorId, role: 'PASTOR' },
      { user_id: mine.treasurerId, role: 'TREASURER' },
    ]);
  });
});

describe('enableChurchFlags', () => {
  it('turns the flags on in that church only, with the operator in the audit log', async () => {
    const { churchId } = await seedTestChurch(appUrl);
    const other = await insertChurch('Otra iglesia');

    await enableChurchFlags(ownerUrl, churchId, ['table-download', 'excel-export'], 'dev-406');

    expect(await enabledKeys(churchId)).toEqual(['excel-export', 'table-download']);
    expect(await enabledKeys(other.churchId)).toEqual([]);
    const { rows } = await ownerPool.query(`SELECT operator FROM system_audit_logs WHERE action = 'flag.enabled' AND entity_id = 'table-download'`);
    expect(rows).toEqual([{ operator: 'dev-406' }]);
  });

  it('turns a public flag on for everybody, because it has no church', async () => {
    const { churchId } = await seedTestChurch(appUrl);

    await enableChurchFlags(ownerUrl, churchId, ['church-signup'], 'dev-406');

    expect(await flags.isPublicEnabled(owner, 'church-signup')).toBe(true);
    expect(await enabledKeys(churchId)).toContain('church-signup');
  });

  it('turns on nothing when one key does not exist', async () => {
    const { churchId } = await seedTestChurch(appUrl);

    await expect(enableChurchFlags(ownerUrl, churchId, ['excel-export', 'no-existe'], 'dev-406')).rejects.toBeInstanceOf(FlagChangeError);

    expect(await enabledKeys(churchId)).toEqual([]);
  });
});
