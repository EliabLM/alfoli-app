import type { Readable } from 'node:stream';
import ExcelJS from 'exceljs';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { createDb } from './db';
import { TooManyRowsError } from './download';
import { flags } from './flags';
import { downloadMembers, printMembers } from './table-download';
import { createMember, getMemberPage, listFunds, NotAllowedError, recordIncome, setMemberActive } from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

const NOW = new Date('2026-12-18T15:00:00Z');

let a: Church;
let b: Church;

async function read(body: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of body) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

type Downloaded = { fileName: string; heading: string[]; headers: string[]; rows: unknown[][]; totals: unknown[] };

async function download(userId: string, filters: Parameters<typeof downloadMembers>[2] = {}): Promise<Downloaded> {
  const { fileName, body } = await downloadMembers(db, userId, filters, NOW);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await read(body)) as unknown as ArrayBuffer);
  const all: unknown[][] = [];
  book.worksheets[0].eachRow({ includeEmpty: true }, (row) => all.push((row.values as unknown[]).slice(1)));
  const start = all.findIndex((cells) => cells[0] === 'Nombre');
  return {
    fileName,
    heading: all.slice(0, start).flatMap((cells) => cells.filter((cell): cell is string => typeof cell === 'string')),
    headers: all[start] as string[],
    rows: all.slice(start + 1, -1),
    totals: all[all.length - 1],
  };
}

const cell = (result: Downloaded, header: string) => result.rows.map((cells) => cells[result.headers.indexOf(header)] ?? null);

const turnOn = (church: Church, key = 'table-download') => flags.set(owner, { key, enabled: true, churchId: church.churchId, operator: 'ops' });

const markClaim = (church: Church, name: string) =>
  asApp({ churchId: church.churchId, userId: church.treasurerId }, (client) =>
    client.query(`UPDATE members SET claim_since = '2026-12-12' WHERE name = $1`, [name]),
  );

async function tithe(church: Church, memberId: string, date: string, amount: string, incomeClass: 'TITHE' | 'OFFERING' = 'TITHE') {
  const general = (await listFunds(db, church.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;
  await recordIncome(db, church.treasurerId, { date, concept: '', amount, fundId: general.id, incomeClass, accountId: church.cashId, memberId });
}

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  await turnOn(a);
  await turnOn(b);
  const ana = await createMember(db, a.treasurerId, { name: 'Ana Prueba', type: 'PERSON' });
  const rincon = await createMember(db, a.treasurerId, { name: 'Familia Rincón Prueba', type: 'FAMILY' });
  const gone = await createMember(db, a.treasurerId, { name: 'Zoila Prueba', type: 'PERSON' });
  await createMember(db, b.treasurerId, { name: 'Ana Ajena', type: 'PERSON' });
  await tithe(a, ana.id, '2026-11-15', '50.000');
  await tithe(a, ana.id, '2026-12-06', '70.000');
  await tithe(a, rincon.id, '2026-12-01', '100.000');
  await tithe(a, rincon.id, '2026-12-02', '30.000', 'OFFERING');
  await setMemberActive(db, a.treasurerId, gone.id, false);
});

describe('downloadMembers', () => {
  it('gives every member who meets the filters, in the order of the screen, with the figures of the list, and nothing of another church', async () => {
    const file = await download(a.treasurerId);
    const screen = await getMemberPage(db, a.treasurerId);

    expect(file.fileName).toBe('Iglesia-A-Miembros.xlsx');
    expect(file.heading).toEqual([
      'Iglesia A',
      'Miembros',
      'Filtros: ninguno',
      'Generada el 18 de diciembre de 2026 a las 10:00 a. m. por Tesorero Iglesia A, tesorero · 3 miembros.',
    ]);
    expect(file.headers).toEqual(['Nombre', 'Tipo', 'Diezmos', 'Último diezmo', 'Total', 'Estado']);
    expect(cell(file, 'Nombre')).toEqual(screen.page.rows.map((row) => row.name));
    expect(cell(file, 'Nombre')).toEqual(['Ana Prueba', 'Familia Rincón Prueba', 'Zoila Prueba']);
    expect(cell(file, 'Tipo')).toEqual(['Persona', 'Familia', 'Persona']);
    expect(cell(file, 'Diezmos')).toEqual([2, 1, 0]);
    expect(cell(file, 'Último diezmo')).toEqual([new Date('2026-12-06T00:00:00Z'), new Date('2026-12-01T00:00:00Z'), null]);
    expect(cell(file, 'Total')).toEqual([120_000, 130_000, 0]);
    expect(cell(file, 'Estado')).toEqual(['Activo', 'Activo', 'Desactivado']);
    expect(Array.from({ length: 5 }, (_, index) => file.totals[index] ?? null)).toEqual(['Totales · 3 miembros', null, 3, null, 250_000]);
  });

  it('reads the search and the status like the screen, and ignores nothing that the screen keeps', async () => {
    const searched = await download(a.treasurerId, { search: 'prueba', status: 'ACTIVE' });

    expect(cell(searched, 'Nombre')).toEqual(['Ana Prueba', 'Familia Rincón Prueba']);
    expect(searched.heading[2]).toBe('Filtros: Búsqueda «prueba» · Activos');
    expect(cell(await download(a.treasurerId, { status: 'INACTIVE' }), 'Nombre')).toEqual(['Zoila Prueba']);
    expect(cell(await download(a.treasurerId, { search: 'rincon' }), 'Nombre')).toEqual(['Familia Rincón Prueba']);
  });

  it('adds the claim column only with the member-claim flag on', async () => {
    await markClaim(a, 'Familia Rincón Prueba');
    expect((await download(a.treasurerId)).headers).not.toContain('Reclamo en trámite');

    await turnOn(a, 'member-claim');
    const file = await download(a.treasurerId);
    expect(file.headers).toEqual(['Nombre', 'Tipo', 'Diezmos', 'Último diezmo', 'Total', 'Estado', 'Reclamo en trámite']);
    expect(cell(file, 'Reclamo en trámite')).toEqual([null, 'Sí', null]);
  });

  it('lets the pastor download it too, and leaves the table, the search and the status in the log', async () => {
    await download(a.pastorId, { search: 'ana', status: 'ACTIVE' });

    const logged = (await auditLog(a.churchId)).filter((entry) => entry.action === 'church.tableDownloaded');
    expect(logged).toEqual([
      {
        userId: a.pastorId,
        action: 'church.tableDownloaded',
        entity: 'Church',
        entityId: a.churchId,
        before: null,
        after: { table: 'MEMBERS', search: 'ana', status: 'ACTIVE' },
      },
    ]);
  });

  it('only gives the members of the church of who asks', async () => {
    expect(cell(await download(b.treasurerId), 'Nombre')).toEqual(['Ana Ajena']);
    expect(cell(await download(b.pastorId, { search: 'prueba' }), 'Nombre')).toEqual([]);
  });

  it('refuses more than 5.000 members before giving a byte, and logs nothing', async () => {
    await asApp({ churchId: a.churchId, userId: a.treasurerId }, (client) =>
      client.query(
        `INSERT INTO members (id, church_id, name, type, active) SELECT gen_random_uuid(), $1, 'Miembro ' || n, 'PERSON', true FROM generate_series(1, 5000) AS n`,
        [a.churchId],
      ),
    );
    const before = await auditLog(a.churchId);

    await expect(downloadMembers(db, a.treasurerId, {}, NOW)).rejects.toThrow(TooManyRowsError);
    await expect(downloadMembers(db, a.treasurerId, {}, NOW)).rejects.toThrow(
      'Son 5.003 miembros; acote las fechas o los filtros para descargar hasta 5.000.',
    );
    expect(await auditLog(a.churchId)).toEqual(before);
  });

  it('refuses with the flag off', async () => {
    await flags.set(owner, { key: 'table-download', enabled: false, churchId: a.churchId, operator: 'ops' });

    await expect(downloadMembers(db, a.treasurerId, {}, NOW)).rejects.toBeInstanceOf(NotAllowedError);
  });
});

describe('printMembers', () => {
  const printed = async (userId: string, filters: Parameters<typeof printMembers>[2] = {}) => {
    const result = await printMembers(db, userId, filters, NOW);
    if (!result.ok) throw new Error(result.error);
    return result.sheet;
  };

  it('gives the rows of the screen and says the same as the Excel', async () => {
    const sheet = await printed(a.treasurerId, { status: 'ACTIVE' });
    const file = await download(a.treasurerId, { status: 'ACTIVE' });

    expect(sheet.layout).toBe('MEMBERS');
    expect(sheet.heading).toEqual(file.heading);
    expect(sheet.short).toBe('Miembros · Activos');
    expect(sheet.rows).toEqual([
      { name: 'Ana Prueba', type: 'Persona', tithes: '2', lastTithe: '06/12/2026', total: '$120.000', status: 'Activo', mark: null },
      { name: 'Familia Rincón Prueba', type: 'Familia', tithes: '1', lastTithe: '01/12/2026', total: '$130.000', status: 'Activo', mark: null },
    ]);
    expect(sheet.totals).toEqual({ label: 'Totales · 2 miembros', tithes: '3', total: '$250.000' });
  });

  it('marks who has an open claim only with the flag on, and the pastor prints the same rows', async () => {
    await markClaim(a, 'Familia Rincón Prueba');
    expect((await printed(a.treasurerId)).rows.map((row) => row.mark)).toEqual([null, null, null]);

    await turnOn(a, 'member-claim');
    const treasurer = await printed(a.treasurerId);
    expect(treasurer.rows.map((row) => row.mark)).toEqual([null, 'Reclamo en trámite', null]);
    expect((await printed(a.pastorId)).rows).toEqual(treasurer.rows);
  });

  it('leaves nothing in the log and nothing of another church', async () => {
    const before = await auditLog(a.churchId);

    expect((await printed(a.pastorId, { search: 'ajena' })).rows).toEqual([]);
    expect((await printed(b.treasurerId)).rows.map((row) => row.name)).toEqual(['Ana Ajena']);
    expect(await auditLog(a.churchId)).toEqual(before);
  });

  it('refuses with the flag off', async () => {
    await flags.set(owner, { key: 'table-download', enabled: false, churchId: a.churchId, operator: 'ops' });

    await expect(printMembers(db, a.treasurerId, {}, NOW)).rejects.toBeInstanceOf(NotAllowedError);
  });
});
