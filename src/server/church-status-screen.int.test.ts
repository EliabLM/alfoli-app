import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { church as makeChurch, type Church } from '@/test/church';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { statusScreenExtras } from './church-status-screen';
import { createChurch } from './churches';
import { createDb } from './db';
import { flags } from './flags';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);
const env = { ALFOLI_LEGAL_EMAIL: 'alfoli@ejemplo.test' };

let a: Church;
let b: Church;

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

async function setStatus(church: Church, status: 'PENDING' | 'WITHDRAWN'): Promise<void> {
  const client = await ownerPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [church.churchId]);
    await client.query(
      `UPDATE churches SET status = $1::"ChurchStatus", withdrawn_at = CASE WHEN $1 = 'WITHDRAWN' THEN '2027-01-15T15:00:00-05:00'::timestamptz END`,
      [status],
    );
    await client.query('COMMIT');
  } finally {
    client.release();
  }
}

async function signUp(name: string, slug: string): Promise<{ churchId: string; userId: string }> {
  return createChurch(
    db,
    { churchName: name, treasurer: { name: `Tesorero ${name}`, email: `tesorero-${slug}@ejemplo.test`, password: 'clave-segura-123' } },
    { signup: { types: ['TERMS', 'ALFOLI_NOTICE', 'CHURCH_NOTICE'], representsChurch: true } },
  );
}

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
});

describe('what the withdrawn screen adds', () => {
  beforeEach(async () => {
    await setStatus(a, 'WITHDRAWN');
  });

  it('is the delivered Excel and the email of Alfolí when the flag of the church is on', async () => {
    await flags.set(owner, { key: 'church-details', enabled: true, churchId: a.churchId, operator: 'test' });

    expect(await statusScreenExtras(db, a.treasurerId, env)).toEqual({ acceptedTexts: null, alfoliEmail: 'alfoli@ejemplo.test', excelDelivered: true });
    expect(await statusScreenExtras(db, a.pastorId, env)).toMatchObject({ alfoliEmail: 'alfoli@ejemplo.test', excelDelivered: true });
  });

  it('has no email line when the variable is empty or missing, but keeps the Excel line', async () => {
    await flags.set(owner, { key: 'church-details', enabled: true, operator: 'test' });

    expect(await statusScreenExtras(db, a.treasurerId, { ALFOLI_LEGAL_EMAIL: '  ' })).toMatchObject({ alfoliEmail: null, excelDelivered: true });
    expect(await statusScreenExtras(db, a.treasurerId, {})).toMatchObject({ alfoliEmail: null, excelDelivered: true });
  });

  it('is not behind the flag of the notice at the sign-in, which keeps the church out of this screen', async () => {
    await flags.set(owner, { key: 'church-withdrawal', enabled: true, churchId: a.churchId, operator: 'test' });

    expect(await statusScreenExtras(db, a.treasurerId, env)).toEqual({ acceptedTexts: null, alfoliEmail: null, excelDelivered: false });
  });

  it('is nothing with the flag off or on only for another church', async () => {
    expect(await statusScreenExtras(db, a.treasurerId, env)).toEqual({ acceptedTexts: null, alfoliEmail: null, excelDelivered: false });

    await flags.set(owner, { key: 'church-details', enabled: true, churchId: b.churchId, operator: 'test' });

    expect(await statusScreenExtras(db, a.treasurerId, env)).toEqual({ acceptedTexts: null, alfoliEmail: null, excelDelivered: false });
  });
});

describe('what the in-review screen adds', () => {
  it('is the three texts the treasurer accepted when registering, with their version and day', async () => {
    await flags.set(owner, { key: 'legal-texts', enabled: true, operator: 'test' });
    const pending = await signUp('Iglesia Pendiente', 'pendiente');

    const extras = await statusScreenExtras(db, pending.userId, env);

    expect(extras.excelDelivered).toBe(false);
    expect(extras.alfoliEmail).toBeNull();
    expect(extras.acceptedTexts?.map((text) => [text.type, text.version, text.readable])).toEqual([
      ['TERMS', '1', true],
      ['ALFOLI_NOTICE', '1', true],
      ['CHURCH_NOTICE', '1', true],
    ]);
    expect(extras.acceptedTexts?.[2].title).toBe('Aviso de privacidad de Iglesia Pendiente');
    expect(extras.acceptedTexts?.[0].acceptedOn).toMatch(/^\d{1,2} de \w+ de \d{4}$/);
    expect(extras.acceptedTexts?.[2].blocks?.length).toBeGreaterThan(0);
  });

  it('fills the texts with the email of Alfolí from the variable', async () => {
    await flags.set(owner, { key: 'legal-texts', enabled: true, operator: 'test' });
    const pending = await signUp('Iglesia Pendiente', 'pendiente');

    const extras = await statusScreenExtras(db, pending.userId, env);
    const shown = JSON.stringify(extras.acceptedTexts?.map((text) => text.blocks));

    expect(shown).toContain('alfoli@ejemplo.test');
  });

  it('is nothing with the flag legal-texts off', async () => {
    await flags.set(owner, { key: 'legal-texts', enabled: true, operator: 'test' });
    const pending = await signUp('Iglesia Pendiente', 'pendiente');
    await flags.set(owner, { key: 'legal-texts', enabled: false, operator: 'test' });

    expect((await statusScreenExtras(db, pending.userId, env)).acceptedTexts).toBeNull();
  });

  it('is nothing for a church that is active, whatever it accepted', async () => {
    await flags.set(owner, { key: 'legal-texts', enabled: true, operator: 'test' });

    expect(await statusScreenExtras(db, a.treasurerId, env)).toEqual({ acceptedTexts: null, alfoliEmail: null, excelDelivered: false });
  });

  it('is only for the treasurer: a pastor accepted nothing', async () => {
    await flags.set(owner, { key: 'legal-texts', enabled: true, operator: 'test' });
    await setStatus(a, 'PENDING');

    expect(await statusScreenExtras(db, a.pastorId, env)).toEqual({ acceptedTexts: null, alfoliEmail: null, excelDelivered: false });
  });

  it('never shows the acceptances of another church', async () => {
    await flags.set(owner, { key: 'legal-texts', enabled: true, operator: 'test' });
    await signUp('Iglesia Pendiente', 'pendiente');
    await setStatus(a, 'PENDING');

    expect((await statusScreenExtras(db, a.treasurerId, env)).acceptedTexts).toEqual([]);
  });
});
