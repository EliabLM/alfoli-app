import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { ChurchSignupInput } from '@/domain/church-signup';
import { EMAIL_TAKEN_MESSAGE } from '@/domain/church-signup';
import { LEGAL_TEXT_VERSIONS } from '@/domain/legal-texts';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { auth } from './auth';
import { createAttemptLimiter } from './attempt-limit';
import { registerChurch, SignupError, TooManyAttemptsError } from './church-signup';
import { findChurchOfUser } from './churches';
import { createDb } from './db';
import { createFlags, FlagOffError } from './flags';
import { FLAGS } from '@/domain/flag-registry';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);
const flags = createFlags(FLAGS);

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

const registration = (overrides: Partial<ChurchSignupInput['treasurer']> = {}, church: Partial<ChurchSignupInput['church']> = {}): ChurchSignupInput => ({
  church: {
    name: 'Casa de Oración Ejemplo',
    nit: '',
    city: 'Ciudad de Prueba',
    address: 'Calle 1 # 2-3',
    phone: '300 000 0000',
    email: 'iglesia@ejemplo.test',
    representative: 'Pastor Ejemplo',
    ...church,
  },
  treasurer: { name: 'Ana Prueba', email: 'ana@ejemplo.test', password: 'clave-segura-123', ...overrides },
  accepted: ['TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE'],
});

const ip = (value = '203.0.113.7') => ({ ip: value, limiter: createAttemptLimiter({ max: 100, windowMs: 60_000 }) });

async function inChurch<T = Record<string, unknown>>(churchId: string, sql: string): Promise<T[]> {
  const client = await ownerPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
    const { rows } = await client.query(sql);
    await client.query('COMMIT');
    return rows;
  } finally {
    client.release();
  }
}

const count = async (table: string) => Number((await ownerPool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n);

beforeEach(async () => {
  await resetDatabase();
  await flags.set(owner, { key: 'church-signup', enabled: true, operator: 'test' });
  await flags.set(owner, { key: 'legal-texts', enabled: true, operator: 'test' });
});

describe('the registration with its flag off', () => {
  it('is rejected and creates nothing', async () => {
    await flags.set(owner, { key: 'church-signup', enabled: false, operator: 'test' });

    const attempt = registerChurch(db, registration(), ip());

    await expect(attempt).rejects.toBeInstanceOf(FlagOffError);
    expect(await count('users')).toBe(0);
    expect(await count('churches')).toBe(0);
  });
});

describe('a complete registration', () => {
  it('leaves a pending church with its catalogs, no activation date and the treasurer in it', async () => {
    const { churchId, userId } = await registerChurch(db, registration(), ip());

    const [church] = await inChurch(churchId, `SELECT name, status::text, nit, city, address, phone, email, representative, contact, activated_at FROM churches`);
    expect(church).toEqual({
      name: 'Casa de Oración Ejemplo',
      status: 'PENDING',
      nit: null,
      city: 'Ciudad de Prueba',
      address: 'Calle 1 # 2-3',
      phone: '300 000 0000',
      email: 'iglesia@ejemplo.test',
      representative: 'Pastor Ejemplo',
      contact: null,
      activated_at: null,
    });
    expect(await inChurch(churchId, `SELECT user_id, role::text FROM memberships`)).toEqual([{ user_id: userId, role: 'TREASURER' }]);
    expect((await inChurch(churchId, `SELECT name FROM funds ORDER BY name`)).map((row) => row.name)).toEqual(['Diezmo de diezmos', 'General']);
    expect((await inChurch(churchId, `SELECT name FROM money_accounts ORDER BY name`)).map((row) => row.name)).toEqual(['Efectivo', 'Nequi del tesorero']);
    expect(await inChurch(churchId, `SELECT count(*)::int AS n FROM line_items`)).toEqual([{ n: 3 }]);
  });

  it('saves the three acceptances with the declaration of representation, and logs them', async () => {
    const { churchId, userId } = await registerChurch(db, registration(), ip());

    const rows = await inChurch(churchId, `SELECT user_id, text_type::text, text_version, represents_church FROM privacy_acceptances ORDER BY text_type`);
    expect(rows).toEqual([
      { user_id: userId, text_type: 'ALFOLI_NOTICE', text_version: LEGAL_TEXT_VERSIONS.ALFOLI_NOTICE, represents_church: false },
      { user_id: userId, text_type: 'CHURCH_NOTICE', text_version: LEGAL_TEXT_VERSIONS.CHURCH_NOTICE, represents_church: false },
      { user_id: userId, text_type: 'TERMS', text_version: LEGAL_TEXT_VERSIONS.TERMS, represents_church: true },
    ]);
    const log = await inChurch(churchId, `SELECT action, user_id FROM audit_logs ORDER BY seq`);
    expect(log.map((row) => row.action)).toEqual(['church.created', 'legal.accepted', 'legal.accepted', 'legal.accepted']);
    expect(log.every((row) => row.user_id === userId)).toBe(true);
  });

  it('lets the treasurer in with the email and password, and sees the church in review', async () => {
    const { userId } = await registerChurch(db, registration({ email: 'Ana@Ejemplo.test' }), ip());

    const session = await auth.api.signInEmail({ body: { email: 'ana@ejemplo.test', password: 'clave-segura-123' } });
    expect(session.user.id).toBe(userId);
    expect(await findChurchOfUser(db, userId)).toMatchObject({ name: 'Casa de Oración Ejemplo', role: 'TREASURER', status: 'PENDING' });
  });

  it('keeps the NIT when the church has one', async () => {
    const { churchId } = await registerChurch(db, registration({}, { nit: '900.123.456-7' }), ip());

    expect(await inChurch(churchId, `SELECT nit FROM churches`)).toEqual([{ nit: '900.123.456-7' }]);
  });

  it('inherits what was turned on for every church before it existed', async () => {
    await flags.set(owner, { key: 'excel-export', enabled: true, operator: 'test' });

    const { churchId } = await registerChurch(db, registration(), ip());

    expect([...(await flags.enabledFor(db, churchId))].sort()).toEqual(['excel-export', 'legal-texts']);
  });
});

describe('a registration that cannot be completed', () => {
  it('says what is missing, per field, and creates nothing', async () => {
    const attempt = registerChurch(db, { ...registration(), accepted: ['TERMS'] }, ip());

    await expect(attempt).rejects.toMatchObject({
      errors: ['Falta marcar: Aviso de privacidad de Alfolí; Aviso de privacidad de la iglesia.'],
      fields: { ALFOLI_NOTICE: expect.any(String), CHURCH_NOTICE: expect.any(String) },
    });
    await expect(attempt).rejects.toBeInstanceOf(SignupError);
    expect(await count('users')).toBe(0);
    expect(await count('churches')).toBe(0);
  });

  it('rejects an email that already has an account, and leaves the other church alone', async () => {
    await registerChurch(db, registration(), ip());

    const attempt = registerChurch(db, registration({ email: ' ANA@ejemplo.test ' }, { name: 'Otra iglesia' }), ip('198.51.100.1'));

    await expect(attempt).rejects.toMatchObject({ errors: [EMAIL_TAKEN_MESSAGE], fields: { email: EMAIL_TAKEN_MESSAGE } });
    expect(await count('users')).toBe(1);
    expect(await count('churches')).toBe(1);
  });

  it('rejects the email of a pastor as well', async () => {
    await ownerPool.query(`INSERT INTO users (id, name, email, email_verified, created_at, updated_at) VALUES ('p1', 'Pastor', 'ana@ejemplo.test', false, now(), now())`);

    await expect(registerChurch(db, registration(), ip())).rejects.toMatchObject({ fields: { email: EMAIL_TAKEN_MESSAGE } });
    expect(await count('churches')).toBe(0);
  });

  it('lets only one of two registrations with the same email at the same time through', async () => {
    const results = await Promise.allSettled([
      registerChurch(db, registration({}, { name: 'Iglesia Uno' }), ip('198.51.100.1')),
      registerChurch(db, registration({}, { name: 'Iglesia Dos' }), ip('198.51.100.2')),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((result) => result.status === 'rejected') as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({ fields: { email: EMAIL_TAKEN_MESSAGE } });
    expect(await count('users')).toBe(1);
    expect(await count('churches')).toBe(1);
  });

  it('leaves nothing half done when a step after the account fails', async () => {
    await flags.set(owner, { key: 'legal-texts', enabled: false, operator: 'test' });

    const attempt = registerChurch(db, registration(), ip());

    await expect(attempt).rejects.toBeInstanceOf(FlagOffError);
    for (const table of ['users', 'accounts', 'churches', 'memberships', 'funds', 'privacy_acceptances', 'audit_logs']) {
      expect(await count(table), table).toBe(0);
    }
  });
});

describe('many attempts from the same address', () => {
  it('rejects the ones over the limit, with the time to wait, and creates nothing for them', async () => {
    const limiter = createAttemptLimiter({ max: 2, windowMs: 60_000 });
    const attempt = (n: number, address = '203.0.113.7') =>
      registerChurch(db, registration({ email: `ana${n}@ejemplo.test` }, { name: `Iglesia ${n}` }), { ip: address, limiter });

    await attempt(1);
    await attempt(2);
    const third = attempt(3);

    await expect(third).rejects.toBeInstanceOf(TooManyAttemptsError);
    await expect(third).rejects.toMatchObject({ retryAfterSeconds: expect.any(Number) });
    expect(await count('users')).toBe(2);
    await expect(attempt(4, '198.51.100.9')).resolves.toMatchObject({ email: 'ana4@ejemplo.test' });
  });

  it('counts the attempts that were rejected for an email already taken', async () => {
    const limiter = createAttemptLimiter({ max: 2, windowMs: 60_000 });
    await registerChurch(db, registration(), { ip: '203.0.113.7', limiter });

    await expect(registerChurch(db, registration(), { ip: '203.0.113.7', limiter })).rejects.toBeInstanceOf(SignupError);
    await expect(registerChurch(db, registration(), { ip: '203.0.113.7', limiter })).rejects.toBeInstanceOf(TooManyAttemptsError);
  });

  it('does not count a form that is incomplete, which touches nothing', async () => {
    const limiter = createAttemptLimiter({ max: 1, windowMs: 60_000 });

    await expect(registerChurch(db, { ...registration(), accepted: [] }, { ip: '203.0.113.7', limiter })).rejects.toBeInstanceOf(SignupError);

    await expect(registerChurch(db, registration(), { ip: '203.0.113.7', limiter })).resolves.toMatchObject({ email: 'ana@ejemplo.test' });
  });

  it('does not say anything about the church when the flag is off, even over the limit', async () => {
    await flags.set(owner, { key: 'church-signup', enabled: false, operator: 'test' });
    const limiter = createAttemptLimiter({ max: 1, windowMs: 60_000 });

    for (let n = 0; n < 3; n += 1) {
      await expect(registerChurch(db, registration(), { ip: '203.0.113.7', limiter })).rejects.toBeInstanceOf(FlagOffError);
    }
  });
});
