import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import ExcelJS from 'exceljs';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { centsFromDecimal } from '@/domain/money';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { createDb } from './db';
import { NotFoundError, TooManyRowsError } from './download';
import { flags } from './flags';
import { downloadFundLedger, printFundLedger } from './table-download';
import { createFund, getFundLedgerPage, inChurchOf, listFunds, NotAllowedError } from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

const NOW = new Date('2026-12-18T15:00:00Z');
const NOVEMBER = { from: '2026-11-01', to: '2026-11-30' };

let a: Church;
let b: Church;
let building: { id: string };
let strings: { id: string };
let theirs: { id: string };

async function read(body: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of body) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

type Downloaded = { fileName: string; heading: string[]; headers: string[]; rows: unknown[][]; totals: unknown[]; net: unknown[] };

async function download(userId: string, fundId: string, filters: Parameters<typeof downloadFundLedger>[3] = {}): Promise<Downloaded> {
  const { fileName, body } = await downloadFundLedger(db, userId, fundId, filters, NOW);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await read(body)) as unknown as ArrayBuffer);
  const all: unknown[][] = [];
  book.worksheets[0].eachRow({ includeEmpty: true }, (row) => all.push((row.values as unknown[]).slice(1)));
  const start = all.findIndex((cells) => cells[0] === 'Fecha');
  return {
    fileName,
    heading: all.slice(0, start).flatMap((cells) => cells.filter((cell): cell is string => typeof cell === 'string')),
    headers: all[start] as string[],
    rows: all.slice(start + 1, -2),
    totals: all[all.length - 2],
    net: all[all.length - 1],
  };
}

const first = (cells: unknown[], count: number) => Array.from({ length: count }, (_, index) => cells[index] ?? null);
const cell = (result: Downloaded, header: string) => result.rows.map((cells) => cells[result.headers.indexOf(header)] ?? null);
const cents = (value: unknown) => (value === null ? null : centsFromDecimal((value as number).toFixed(2)));

const turnOn = (church: Church) => flags.set(owner, { key: 'table-download', enabled: true, churchId: church.churchId, operator: 'ops' });

type Movement = { type: 'OPENING_BALANCE' | 'OUTFLOW'; date: string; concept: string; amount: string };

async function seed(church: Church, fundId: string, movements: Movement[]) {
  await inChurchOf(db, church.treasurerId, ({ tx, churchId }) =>
    tx.fundEntry.createMany({
      data: movements.map((movement) => ({
        id: randomUUID(),
        churchId,
        fundId,
        type: movement.type,
        date: new Date(`${movement.date}T00:00:00Z`),
        concept: movement.concept,
        amount: movement.amount,
        recordedBy: church.treasurerId,
      })),
    }),
  );
}

async function transfer(church: Church, toFundId: string, date: string, concept: string, amount: string) {
  const general = (await listFunds(db, church.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;
  await inChurchOf(db, church.treasurerId, ({ tx, churchId }) =>
    tx.entry.create({
      data: { id: randomUUID(), churchId, type: 'FUND_TRANSFER', date: new Date(`${date}T00:00:00Z`), concept, amount, fundId: general.id, toFundId, accountId: church.cashId, recordedBy: church.treasurerId },
    }),
  );
}

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  await turnOn(a);
  await turnOn(b);
  building = await createFund(db, a.treasurerId, { name: 'Protemplo' });
  strings = await createFund(db, a.treasurerId, { name: 'Cuerdas' });
  theirs = await createFund(db, b.treasurerId, { name: 'Protemplo' });
  await seed(a, building.id, [
    { type: 'OPENING_BALANCE', date: '2026-10-31', concept: 'Saldo inicial', amount: '1000000.00' },
    { type: 'OUTFLOW', date: '2026-11-06', concept: 'Cemento', amount: '200000.00' },
    { type: 'OUTFLOW', date: '2026-11-20', concept: 'Arena', amount: '50000.00' },
    { type: 'OUTFLOW', date: '2026-12-02', concept: 'Varillas', amount: '100000.00' },
  ]);
  await transfer(a, building.id, '2026-11-05', 'Diezmo de diezmos', '300000.00');
  await seed(a, strings.id, [{ type: 'OUTFLOW', date: '2026-11-07', concept: 'Cuerdas del bajo', amount: '999000.00' }]);
  await seed(b, theirs.id, [
    { type: 'OPENING_BALANCE', date: '2026-10-31', concept: 'Saldo inicial Beta', amount: '777000.00' },
    { type: 'OUTFLOW', date: '2026-11-08', concept: 'Cemento Beta', amount: '11000.00' },
  ]);
});

describe('downloadFundLedger', () => {
  it('gives every movement of the fund that meets the dates, oldest first, with the Saldo of the screen and nothing of another fund or church', async () => {
    const file = await download(a.treasurerId, building.id, NOVEMBER);

    expect(file.fileName).toBe('Iglesia-A-Protemplo-2026-11-01-a-2026-11-30.xlsx');
    expect(file.heading).toEqual([
      'Iglesia A',
      'Libro del fondo Protemplo',
      'Filtros: 1 al 30 de noviembre de 2026',
      'Generada el 18 de diciembre de 2026 a las 10:00 a. m. por Tesorero Iglesia A, tesorero · 3 movimientos, de la más vieja a la más reciente.',
    ]);
    expect(file.headers).toEqual(['Fecha', 'Concepto', 'Entra', 'Sale', 'Saldo', 'Tipo', 'Estado', 'Miembro', 'Anulación', 'Motivo de la anulación']);
    expect(cell(file, 'Concepto')).toEqual(['Diezmo de diezmos', 'Cemento', 'Arena']);
    expect(cell(file, 'Tipo')).toEqual(['Traslado a un fondo', 'Salida', 'Salida']);
    expect(cell(file, 'Estado')).toEqual(['Pendiente', null, null]);
    expect(cell(file, 'Entra').map(cents)).toEqual([30_000_000n, null, null]);
    expect(cell(file, 'Sale').map(cents)).toEqual([null, 20_000_000n, 5_000_000n]);
    expect(cell(file, 'Saldo').map(cents)).toEqual([130_000_000n, 110_000_000n, 105_000_000n]);
    expect(first(file.totals, 5)).toEqual(['Totales · 3 movimientos', null, 300_000, 250_000, null]);
    expect(first(file.net, 3)).toEqual(['Neto (entra − sale)', null, 50_000]);
  });

  it('says the same as the screen: the same rows with the same balance, and only the dates and the side filter', async () => {
    const screen = await getFundLedgerPage(db, a.treasurerId, building.id, { filters: NOVEMBER });
    const file = await download(a.treasurerId, building.id, NOVEMBER);

    expect(screen!.page.total).toBe(file.rows.length);
    expect([...screen!.page.rows].reverse().map((row) => row.concept)).toEqual(cell(file, 'Concepto'));
    expect([...screen!.page.rows].reverse().map((row) => row.balance)).toEqual(cell(file, 'Saldo').map(cents));
  });

  it('leaves out the Saldo with the side filter, and keeps the totals', async () => {
    const file = await download(a.treasurerId, building.id, { sides: ['OUT'] });

    expect(file.headers).not.toContain('Saldo');
    expect(cell(file, 'Concepto')).toEqual(['Cemento', 'Arena', 'Varillas']);
    expect(file.heading[2]).toBe('Filtros: Sale');
    expect(first(file.totals, 4)).toEqual(['Totales · 3 movimientos', null, 0, 350_000]);
    expect(first(file.net, 3)).toEqual(['Neto (entra − sale)', null, -350_000]);
  });

  it('lets the pastor download it too, and leaves the table, the fund and the filters in the log', async () => {
    await download(a.pastorId, building.id, { sides: ['IN'], ...NOVEMBER });

    const logged = (await auditLog(a.churchId)).filter((entry) => entry.action === 'church.tableDownloaded');
    expect(logged).toEqual([
      {
        userId: a.pastorId,
        action: 'church.tableDownloaded',
        entity: 'Church',
        entityId: a.churchId,
        before: null,
        after: { table: 'FUND_LEDGER', fundId: building.id, sides: ['IN'], ...NOVEMBER },
      },
    ]);
  });

  it('is not found for a fund of another church, the General fund, or an id that is no fund', async () => {
    const general = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!;
    const before = await auditLog(a.churchId);

    for (const fundId of [theirs.id, general.id, randomUUID(), 'no-es-un-id']) {
      await expect(downloadFundLedger(db, a.treasurerId, fundId, {}, NOW)).rejects.toBeInstanceOf(NotFoundError);
    }
    await expect(downloadFundLedger(db, b.treasurerId, building.id, {}, NOW)).rejects.toBeInstanceOf(NotFoundError);
    expect(await auditLog(a.churchId)).toEqual(before);
  });

  it('refuses more than 5.000 movements before giving a byte, and logs nothing', async () => {
    await seed(
      a,
      building.id,
      Array.from({ length: 5_000 }, (_, index) => ({ type: 'OUTFLOW' as const, date: '2026-11-15', concept: `Salida ${index}`, amount: '1000.00' })),
    );
    const before = await auditLog(a.churchId);

    await expect(downloadFundLedger(db, a.treasurerId, building.id, {}, NOW)).rejects.toThrow(TooManyRowsError);
    await expect(downloadFundLedger(db, a.treasurerId, building.id, {}, NOW)).rejects.toThrow(
      'Son 5.005 movimientos; acote las fechas o los filtros para descargar hasta 5.000.',
    );
    expect(await auditLog(a.churchId)).toEqual(before);
  });

  it('refuses with the flag off', async () => {
    await flags.set(owner, { key: 'table-download', enabled: false, churchId: a.churchId, operator: 'ops' });

    await expect(downloadFundLedger(db, a.treasurerId, building.id, {}, NOW)).rejects.toBeInstanceOf(NotAllowedError);
  });
});

describe('printFundLedger', () => {
  const printed = async (userId: string, fundId: string, filters: Parameters<typeof printFundLedger>[3] = {}) => {
    const result = await printFundLedger(db, userId, fundId, filters, NOW);
    if (!result.ok) throw new Error(result.error);
    return result.sheet;
  };

  it('gives the rows of the screen, oldest first, with the Saldo, and says the same as the Excel', async () => {
    const sheet = await printed(a.treasurerId, building.id, NOVEMBER);
    const file = await download(a.treasurerId, building.id, NOVEMBER);

    expect(sheet.layout).toBe('FUND_LEDGER');
    expect(sheet.heading).toEqual(file.heading);
    expect(sheet.short).toBe('Libro del fondo Protemplo · 1 al 30 de noviembre de 2026');
    expect(sheet.rows.map(({ date, title, income, expense, balance }) => ({ date, title, income, expense, balance }))).toEqual([
      { date: '05/11/2026', title: 'Diezmo de diezmos', income: '$300.000', expense: null, balance: '$1.300.000' },
      { date: '06/11/2026', title: 'Cemento', income: null, expense: '$200.000', balance: '$1.100.000' },
      { date: '20/11/2026', title: 'Arena', income: null, expense: '$50.000', balance: '$1.050.000' },
    ]);
    expect(sheet.totals).toEqual({ label: 'Totales · 3 movimientos', income: '$300.000', expense: '$250.000', net: '$50.000' });
  });

  it('has no Saldo with the side filter and says why, and the pastor prints the same rows', async () => {
    const treasurer = await printed(a.treasurerId, building.id, { sides: ['OUT'] });
    const pastor = await printed(a.pastorId, building.id, { sides: ['OUT'] });

    expect(treasurer.balance).toBe(false);
    expect(treasurer.note).not.toBeNull();
    expect(treasurer.rows.map((row) => row.title)).toEqual(['Cemento', 'Arena', 'Varillas']);
    expect(pastor.rows).toEqual(treasurer.rows);
  });

  it('leaves nothing in the log, and is not found for a fund that is not this church’s or not this fund’s', async () => {
    const before = await auditLog(a.churchId);

    await printed(a.treasurerId, building.id);
    await printed(a.pastorId, strings.id);
    await expect(printFundLedger(db, a.treasurerId, theirs.id, {}, NOW)).rejects.toBeInstanceOf(NotFoundError);

    expect(await auditLog(a.churchId)).toEqual(before);
    expect((await printed(a.treasurerId, strings.id)).rows.map((row) => row.title)).toEqual(['Cuerdas del bajo']);
  });

  it('refuses more than 5.000 movements with the message of the Excel, and no sheet', async () => {
    await seed(
      a,
      building.id,
      Array.from({ length: 5_000 }, (_, index) => ({ type: 'OUTFLOW' as const, date: '2026-11-15', concept: `Salida ${index}`, amount: '1000.00' })),
    );

    await expect(printFundLedger(db, a.treasurerId, building.id, {}, NOW)).resolves.toEqual({
      ok: false,
      error: 'Son 5.005 movimientos; acote las fechas o los filtros para descargar hasta 5.000.',
    });
  });

  it('refuses with the flag off and a church that is not active', async () => {
    await flags.set(owner, { key: 'table-download', enabled: false, churchId: a.churchId, operator: 'ops' });
    await expect(printFundLedger(db, a.treasurerId, building.id, {}, NOW)).rejects.toBeInstanceOf(NotAllowedError);

    const client = await ownerPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.church_id', $1, true)`, [b.churchId]);
      await client.query(`UPDATE churches SET status = 'PENDING' WHERE id = $1`, [b.churchId]);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    await expect(printFundLedger(db, b.pastorId, theirs.id, {}, NOW)).rejects.toThrow('Su iglesia está en revisión: todavía no puede registrar nada.');
  });
});
