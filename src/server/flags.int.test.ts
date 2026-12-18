import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { FlagRegistry } from '@/domain/flags';
import { church as makeChurch, auditLog, type Church } from '@/test/church';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { createDb } from './db';
import { createFlags, FlagChangeError, FlagOffError } from './flags';
import { inChurchOf, listAuditLog, NotAllowedError } from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

const registry = {
  'new-screen': { description: 'Pantalla nueva de prueba', scope: 'church' },
  'other-screen': { description: 'Otra pantalla de prueba', scope: 'church' },
  'public-page': { description: 'Página pública de prueba', scope: 'public' },
} as const satisfies FlagRegistry;

const flags = createFlags(registry);

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

let a: Church;
let b: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
});

const enabledFor = async (church: Church) => [...(await flags.enabledFor(db, church.churchId))].sort();
const systemLog = async () =>
  (await ownerPool.query(`SELECT action, entity, entity_id, operator, before, after FROM system_audit_logs ORDER BY seq`)).rows;

describe('a flag nobody turned on', () => {
  it('is off for every church and for the public', async () => {
    expect(await enabledFor(a)).toEqual([]);
    expect(await flags.isPublicEnabled(db, 'public-page')).toBe(false);
  });

  it('shows nothing in the screen of the church and rejects its action called straight on the server', async () => {
    expect(await enabledFor(a)).not.toContain('new-screen');

    const action = inChurchOf(db, a.treasurerId, ({ tx, churchId }) => flags.require(tx, churchId, 'new-screen'));

    await expect(action).rejects.toBeInstanceOf(FlagOffError);
    await expect(action).rejects.toBeInstanceOf(NotAllowedError);
    await expect(action).rejects.toThrow('Esta función todavía no está disponible para su iglesia.');
  });

  it('lets the action through once the church has it on', async () => {
    await flags.set(owner, { key: 'new-screen', enabled: true, churchId: a.churchId, operator: 'ops' });

    await expect(inChurchOf(db, a.treasurerId, ({ tx, churchId }) => flags.require(tx, churchId, 'new-screen'))).resolves.toBeUndefined();
  });
});

describe('a flag turned on for church A only', () => {
  beforeEach(() => flags.set(owner, { key: 'new-screen', enabled: true, churchId: a.churchId, operator: 'ops' }));

  it('is seen by A and not by B', async () => {
    expect(await enabledFor(a)).toEqual(['new-screen']);
    expect(await enabledFor(b)).toEqual([]);
    await expect(inChurchOf(db, b.treasurerId, ({ tx, churchId }) => flags.require(tx, churchId, 'new-screen'))).rejects.toBeInstanceOf(
      FlagOffError,
    );
  });

  it('is a row that B cannot read, whatever the query forgets to filter', async () => {
    const rowsSeenBy = (church: Church) =>
      asApp({ churchId: church.churchId }, async (client) => (await client.query(`SELECT key, enabled FROM church_feature_flags`)).rows);

    expect(await rowsSeenBy(a)).toEqual([{ key: 'new-screen', enabled: true }]);
    expect(await rowsSeenBy(b)).toEqual([]);
    await expect(
      asApp({ churchId: b.churchId }, (client) =>
        client.query(`INSERT INTO church_feature_flags (id, church_id, key, enabled) VALUES (gen_random_uuid(), $1, 'new-screen', true)`, [a.churchId]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it('does not turn on the other flags', async () => {
    expect(await enabledFor(a)).not.toContain('other-screen');
  });
});

describe('a flag turned on for everyone', () => {
  beforeEach(() => flags.set(owner, { key: 'new-screen', enabled: true, operator: 'ops' }));

  it('is seen by every church, also one created afterwards', async () => {
    const c = await makeChurch(db, 'Iglesia C');

    expect(await enabledFor(a)).toEqual(['new-screen']);
    expect(await enabledFor(b)).toEqual(['new-screen']);
    expect(await enabledFor(c)).toEqual(['new-screen']);
    await expect(inChurchOf(db, c.treasurerId, ({ tx, churchId }) => flags.require(tx, churchId, 'new-screen'))).resolves.toBeUndefined();
  });

  it('lets a church turn it off for itself', async () => {
    await flags.set(owner, { key: 'new-screen', enabled: false, churchId: a.churchId, operator: 'ops' });

    expect(await enabledFor(a)).toEqual([]);
    expect(await enabledFor(b)).toEqual(['new-screen']);
  });

  it('cannot be changed with the role the app connects with', async () => {
    await expect(flags.set(db, { key: 'new-screen', enabled: false, operator: 'ops' })).rejects.toThrow();
    expect(await enabledFor(b)).toEqual(['new-screen']);
  });
});

describe('a flag turned off for everyone and on for one church', () => {
  it('is seen by that church only', async () => {
    await flags.set(owner, { key: 'new-screen', enabled: false, operator: 'ops' });
    await flags.set(owner, { key: 'new-screen', enabled: true, churchId: b.churchId, operator: 'ops' });

    expect(await enabledFor(a)).toEqual([]);
    expect(await enabledFor(b)).toEqual(['new-screen']);
  });
});

describe('a public flag', () => {
  it('has only a general value, which anyone can ask without a session', async () => {
    await flags.set(owner, { key: 'public-page', enabled: true, operator: 'ops' });

    expect(await flags.isPublicEnabled(db, 'public-page')).toBe(true);
    expect(await enabledFor(a)).toEqual([]);
  });

  it('rejects the action of a public flag that is off and lets it through once it is on', async () => {
    const action = flags.requirePublic(db, 'public-page');

    await expect(action).rejects.toBeInstanceOf(FlagOffError);
    await expect(action).rejects.toThrow('Esta función todavía no está disponible.');
    await flags.set(owner, { key: 'public-page', enabled: true, operator: 'ops' });
    await expect(flags.requirePublic(db, 'public-page')).resolves.toBeUndefined();
  });

  it('rejects a value for one church', async () => {
    await expect(flags.set(owner, { key: 'public-page', enabled: true, churchId: a.churchId, operator: 'ops' })).rejects.toThrow(
      'La función «public-page» es pública: no tiene iglesia, solo valor general.',
    );
    expect(await flags.isPublicEnabled(db, 'public-page')).toBe(false);
  });
});

describe('changing a flag', () => {
  it('rejects a key that is not in the registry and leaves no trace', async () => {
    const change = flags.set(owner, { key: 'typo', enabled: true, operator: 'ops' });

    await expect(change).rejects.toBeInstanceOf(FlagChangeError);
    await expect(change).rejects.toThrow('La función «typo» no existe. Las que hay: new-screen, other-screen, public-page.');
    expect(await systemLog()).toEqual([]);
    expect((await ownerPool.query(`SELECT count(*)::int AS total FROM feature_flags`)).rows[0].total).toBe(0);
  });

  it('rejects a church that does not exist, and an id that is not one', async () => {
    const missing = '00000000-0000-4000-8000-000000000000';

    await expect(flags.set(owner, { key: 'new-screen', enabled: true, churchId: missing, operator: 'ops' })).rejects.toThrow(
      'No hay una iglesia con ese id.',
    );
    await expect(flags.set(owner, { key: 'new-screen', enabled: true, churchId: 'not-an-id', operator: 'ops' })).rejects.toThrow(
      'No hay una iglesia con ese id.',
    );
    expect(await systemLog()).toEqual([]);
  });

  it('records a general change in the system log, with who did it', async () => {
    await flags.set(owner, { key: 'new-screen', enabled: true, operator: 'ops-uno' });
    await flags.set(owner, { key: 'new-screen', enabled: false, operator: 'ops-dos' });

    expect(await systemLog()).toEqual([
      { action: 'flag.enabled', entity: 'FeatureFlag', entity_id: 'new-screen', operator: 'ops-uno', before: null, after: { flag: 'new-screen', enabled: true } },
      {
        action: 'flag.disabled',
        entity: 'FeatureFlag',
        entity_id: 'new-screen',
        operator: 'ops-dos',
        before: { flag: 'new-screen', enabled: true },
        after: { flag: 'new-screen', enabled: false },
      },
    ]);
  });

  it('records a change for a church in the system log and in the log of that church, not of the other', async () => {
    await flags.set(owner, { key: 'new-screen', enabled: true, churchId: a.churchId, operator: 'ops' });

    expect(await systemLog()).toEqual([
      {
        action: 'flag.enabled',
        entity: 'ChurchFeatureFlag',
        entity_id: 'new-screen',
        operator: 'ops',
        before: null,
        after: { flag: 'new-screen', enabled: true, churchId: a.churchId },
      },
    ]);
    const ofChurch = async (church: Church) => (await auditLog(church.churchId)).filter((entry) => entry.action.startsWith('flag.'));
    expect(await ofChurch(a)).toMatchObject([
      { action: 'flag.enabled', entity: 'ChurchFeatureFlag', after: { flag: 'new-screen', enabled: true, operator: 'ops' } },
    ]);
    expect(await ofChurch(b)).toEqual([]);
  });

  it('is read in Spanish by the church, as made by the system and not by one of its people', async () => {
    await flags.set(owner, { key: 'new-screen', enabled: true, churchId: a.churchId, operator: 'ops' });

    const [entry] = (await listAuditLog(db, a.pastorId)).rows;

    expect(entry).toMatchObject({
      action: 'flag.enabled',
      who: { name: 'Sistema', role: null },
      label: { sentence: 'encendió una función' },
      what: 'new-screen',
    });
    expect(entry.changes).toContainEqual({ field: 'Operador', before: null, after: 'ops' });
  });

  it('records nothing when the value does not change', async () => {
    await flags.set(owner, { key: 'new-screen', enabled: true, churchId: a.churchId, operator: 'ops' });

    expect(await flags.set(owner, { key: 'new-screen', enabled: true, churchId: a.churchId, operator: 'ops' })).toEqual({ changed: false });
    expect(await systemLog()).toHaveLength(1);
    expect((await auditLog(a.churchId)).filter((entry) => entry.action.startsWith('flag.'))).toHaveLength(1);
  });

  it('leaves no value and no log when the log of the church cannot be written', async () => {
    await ownerPool.query(`
      CREATE FUNCTION refuse_flag_log() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'log refused'; END $$`);
    await ownerPool.query(
      `CREATE TRIGGER refuse_flag_log BEFORE INSERT ON audit_logs FOR EACH ROW WHEN (new.action = 'flag.enabled') EXECUTE FUNCTION refuse_flag_log()`,
    );
    try {
      await expect(flags.set(owner, { key: 'new-screen', enabled: true, churchId: a.churchId, operator: 'ops' })).rejects.toThrow();
      expect(await enabledFor(a)).toEqual([]);
      expect(await systemLog()).toEqual([]);
    } finally {
      await ownerPool.query(`DROP TRIGGER refuse_flag_log ON audit_logs`);
      await ownerPool.query(`DROP FUNCTION refuse_flag_log()`);
    }
  });
});

describe('listing the flags', () => {
  it('shows each declared flag with its general value, the one of the church and what comes out', async () => {
    await flags.set(owner, { key: 'new-screen', enabled: true, operator: 'ops' });
    await flags.set(owner, { key: 'other-screen', enabled: true, churchId: a.churchId, operator: 'ops' });
    await flags.set(owner, { key: 'new-screen', enabled: false, churchId: a.churchId, operator: 'ops' });

    expect(await flags.list(owner)).toEqual([
      { key: 'new-screen', description: 'Pantalla nueva de prueba', scope: 'church', general: true, church: null, enabled: true },
      { key: 'other-screen', description: 'Otra pantalla de prueba', scope: 'church', general: null, church: null, enabled: false },
      { key: 'public-page', description: 'Página pública de prueba', scope: 'public', general: null, church: null, enabled: false },
    ]);
    expect(await flags.list(owner, { churchId: a.churchId })).toEqual([
      { key: 'new-screen', description: 'Pantalla nueva de prueba', scope: 'church', general: true, church: false, enabled: false },
      { key: 'other-screen', description: 'Otra pantalla de prueba', scope: 'church', general: null, church: true, enabled: true },
      { key: 'public-page', description: 'Página pública de prueba', scope: 'public', general: null, church: null, enabled: false },
    ]);
  });
});
