import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import ExcelJS from 'exceljs';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { LEDGER_SHEET } from '@/domain/church-export';
import { centsFromDecimal } from '@/domain/money';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { createDb } from './db';
import { flags } from './flags';
import { downloadLedger, printLedger } from './table-download';
import {
  closeReconciliation,
  createMinistry,
  getLedgerPage,
  inChurchOf,
  listFunds,
  listLineItems,
  NotAllowedError,
  openReconciliation,
  recordAccountTransfer,
  recordExpense,
  recordIncome,
  reverseEntry,
  saveDistribution,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

let a: Church;
let b: Church;

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

const NOW = new Date('2026-12-18T15:00:00Z');
const NOVEMBER = { from: '2026-11-01', to: '2026-11-30' };
const ROUTINE = 32;

async function read(body: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of body) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

type Downloaded = { fileName: string; heading: string[]; headers: string[]; rows: unknown[][]; totals: unknown[]; sheet: ExcelJS.Worksheet };

async function download(userId: string, filters: Parameters<typeof downloadLedger>[2] = {}): Promise<Downloaded> {
  const { fileName, body } = await downloadLedger(db, userId, filters, NOW);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await read(body)) as unknown as ArrayBuffer);
  const sheet = book.worksheets[0];
  const all: unknown[][] = [];
  sheet.eachRow({ includeEmpty: true }, (row) => all.push((row.values as unknown[]).slice(1)));
  const start = all.findIndex((cells) => cells[0] === 'Fecha');
  return {
    fileName,
    heading: all.slice(0, start).flatMap((cells) => cells.filter((cell): cell is string => typeof cell === 'string')),
    headers: all[start] as string[],
    rows: all.slice(start + 1, -1),
    totals: all[all.length - 1],
    sheet,
  };
}

const cell = (result: Downloaded, header: string) => result.rows.map((cells) => cells[result.headers.indexOf(header)] ?? null);
const cents = (value: unknown) => (value === null ? null : centsFromDecimal((value as number).toFixed(2)));

const turnOn = (church: Church) => flags.set(owner, { key: 'table-download', enabled: true, churchId: church.churchId, operator: 'ops' });

async function scenario(church: Church, tag: string) {
  const funds = await listFunds(db, church.treasurerId);
  const general = funds.find((fund) => fund.kind === 'GENERAL')!;
  const youth = await createMinistry(db, church.treasurerId, { name: `Jóvenes ${tag}` });
  const praise = await createMinistry(db, church.treasurerId, { name: `Alabanza ${tag}` });
  await inChurchOf(db, church.treasurerId, ({ tx, churchId }) =>
    tx.entry.createMany({
      data: Array.from({ length: ROUTINE }, (_, index) => ({
        id: randomUUID(),
        churchId,
        type: 'EXPENSE' as const,
        date: new Date(Date.UTC(2026, 10, 30 - (index % 28))),
        concept: `Refrigerio ${tag} ${String(index + 1).padStart(2, '0')}`,
        amount: `${index + 1}000.00`,
        fundId: general.id,
        accountId: church.cashId,
        ministryId: youth.id,
        recordedBy: church.treasurerId,
      })),
    }),
  );
  await recordIncome(db, church.treasurerId, {
    date: '2026-11-02',
    concept: `Ofrenda ${tag}`,
    amount: '900.000',
    fundId: general.id,
    incomeClass: 'OFFERING',
    accountId: church.cashId,
  });
  const reversed = await recordExpense(db, church.treasurerId, {
    date: '2026-11-03',
    concept: `Recibo repetido ${tag}`,
    amount: '70.000',
    fundId: general.id,
    accountId: church.nequiId,
    ministryId: youth.id,
    lineItemId: '',
    relatedParty: false,
  });
  await recordExpense(db, church.treasurerId, {
    date: '2026-11-04',
    concept: `Cuerdas ${tag}`,
    amount: '45.000',
    fundId: general.id,
    accountId: church.cashId,
    ministryId: praise.id,
    lineItemId: '',
    relatedParty: false,
  });
  await recordAccountTransfer(db, church.treasurerId, {
    date: '2026-11-05',
    concept: `Consignación ${tag}`,
    amount: '100.000',
    fundId: general.id,
    fromAccountId: church.cashId,
    toAccountId: church.nequiId,
  });
  const meeting = await openReconciliation(db, church.treasurerId, new Date('2026-11-08T20:00:00Z'));
  const items = new Map((await listLineItems(db, church.treasurerId)).map((item) => [item.name, item.id]));
  await saveDistribution(db, church.treasurerId, {
    reconciliationId: meeting.id,
    lines: [{ id: randomUUID(), lineItemId: items.get('Diezmo de diezmos')!, concept: '', ministryId: null, parts: [{ accountId: church.cashId, amount: '50.000' }] }],
  });
  await closeReconciliation(db, church.treasurerId, { reconciliationId: meeting.id, attendeeIds: [church.treasurerId] });
  await reverseEntry(db, church.treasurerId, reversed.id, { reason: `Se registró dos veces ${tag}` }, new Date('2026-11-20T15:00:00Z'));
  return { general, youth, praise };
}

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  await turnOn(a);
  await turnOn(b);
});

describe('downloadLedger', () => {
  it('gives the treasurer every movement that meets the filters, not only a page, oldest first, with the reversals marked', async () => {
    const { youth } = await scenario(a, 'Alfa');
    await scenario(b, 'Beta');

    const file = await download(a.treasurerId, { ministryId: youth.id, ...NOVEMBER });

    expect(file.fileName).toBe('Iglesia-A-Libro-2026-11-01-a-2026-11-30.xlsx');
    expect(file.heading).toEqual([
      'Iglesia A',
      'Libro',
      'Filtros: Jóvenes Alfa · 1 al 30 de noviembre de 2026',
      `Generada el 18 de diciembre de 2026 a las 10:00 a. m. por Tesorero Iglesia A, tesorero · ${ROUTINE + 2} movimientos, de la más vieja a la más reciente.`,
    ]);
    expect(file.headers).toEqual(LEDGER_SHEET.columns.map((column) => column.header));
    expect(file.rows).toHaveLength(ROUTINE + 2);
    expect((cell(file, 'Concepto') as string[]).filter((concept) => concept.includes('Beta'))).toEqual([]);
    const days = (cell(file, 'Fecha') as Date[]).map((date) => date.toISOString().slice(0, 10));
    expect(days).toEqual([...days].sort());
    expect(days[0]).toBe('2026-11-03');
    expect(cell(file, 'Anulación').filter(Boolean)).toEqual(['Anulado después', 'Anulación']);
    expect(cell(file, 'Motivo de la anulación').filter(Boolean)).toEqual(['Se registró dos veces Alfa']);

    const page = await getLedgerPage(db, a.treasurerId, { filters: { ministryId: youth.id, ...NOVEMBER } });
    expect(page.page.total).toBe(file.rows.length);
    expect(page.page.rows.length).toBe(30);

    const income = cell(file, 'Ingreso').reduce<bigint>((sum, value) => sum + (cents(value) ?? 0n), 0n);
    const expense = cell(file, 'Gasto').reduce<bigint>((sum, value) => sum + (cents(value) ?? 0n), 0n);
    const at = (header: string) => cents(file.totals[file.headers.indexOf(header)]);
    expect(file.totals[0]).toBe(`Totales · ${ROUTINE + 2} movimientos`);
    expect([at('Ingreso'), at('Gasto'), at('Neto')]).toEqual([income, expense, income - expense]);
    expect([at('Ingreso'), at('Gasto')]).toEqual([page.summary!.income, page.summary!.expense]);
  });

  it('writes amounts as numbers in pesos and days as dates', async () => {
    const { youth } = await scenario(a, 'Alfa');

    const file = await download(a.treasurerId, { ministryId: youth.id, ...NOVEMBER });

    const row = file.sheet.getRow(file.heading.length + 3);
    const column = (header: string) => row.getCell(file.headers.indexOf(header) + 1);
    expect(column('Fecha').value).toBeInstanceOf(Date);
    expect(column('Fecha').numFmt).toBe('dd/mm/yyyy');
    expect(typeof column('Gasto').value).toBe('number');
    expect(column('Gasto').numFmt).toBe('"$"#,##0;-"$"#,##0');
  });

  it('gives the pastor the same rows, with his name in the heading', async () => {
    const { youth } = await scenario(a, 'Alfa');

    const treasurer = await download(a.treasurerId, { ministryId: youth.id, ...NOVEMBER });
    const pastor = await download(a.pastorId, { ministryId: youth.id, ...NOVEMBER });

    expect(pastor.rows).toEqual(treasurer.rows);
    expect(pastor.heading[3]).toMatch(/ por Pastor Iglesia A, pastor · /);
  });

  it('ignores a filter the screen does not offer, as the screen does, and then shows the Saldo', async () => {
    await scenario(a, 'Alfa');
    const { youth: other } = await scenario(b, 'Beta');

    const file = await download(a.treasurerId, { ministryId: other.id, ...NOVEMBER });
    const page = await getLedgerPage(db, a.treasurerId, { filters: NOVEMBER, size: 100 });

    expect(file.heading[2]).toBe('Filtros: 1 al 30 de noviembre de 2026');
    expect(file.headers).toEqual([...LEDGER_SHEET.columns.map((column) => column.header), 'Saldo']);
    const movements = new Set(page.page.rows.map((row) => row.concept));
    expect(new Set(cell(file, 'Concepto'))).toEqual(movements);
    const balances = cell(file, 'Saldo').filter((value) => value !== null);
    expect(balances).toHaveLength(page.page.total);
    expect(cents(balances.at(-1))).toBe(page.page.rows[0].balance);
  });

  it('puts a transfer between accounts in two lines and a transfer to another fund with the side of the General fund', async () => {
    await scenario(a, 'Alfa');

    const file = await download(a.treasurerId, NOVEMBER);

    const type = cell(file, 'Tipo');
    const lines = (kind: string) =>
      file.rows.filter((_, index) => type[index] === kind).map((cells) => [cells[file.headers.indexOf('Fondo')], cents(cells[file.headers.indexOf('Neto')])]);
    expect(lines('Traslado entre cuentas')).toEqual([
      ['General', -10_000_000n],
      ['General', 10_000_000n],
    ]);
    expect(lines('Traslado a un fondo')).toEqual([['General', -5_000_000n]]);
  });

  it('writes the download in the log with the table and the filters, and nothing of the other church', async () => {
    const { youth } = await scenario(a, 'Alfa');
    await scenario(b, 'Beta');

    await download(a.pastorId, { ministryId: youth.id, kinds: ['EXPENSE'], ...NOVEMBER });

    expect((await auditLog(a.churchId)).filter((entry) => entry.action === 'church.tableDownloaded')).toEqual([
      {
        userId: a.pastorId,
        action: 'church.tableDownloaded',
        entity: 'Church',
        entityId: a.churchId,
        before: null,
        after: { table: 'LEDGER', kinds: ['EXPENSE'], ministryId: youth.id, ...NOVEMBER },
      },
    ]);
    expect((await auditLog(b.churchId)).filter((entry) => entry.action === 'church.tableDownloaded')).toEqual([]);
  });

  it('refuses more than 5.000 movements with no file and no log entry', async () => {
    const { general } = await scenario(a, 'Alfa');
    await inChurchOf(db, a.treasurerId, ({ tx, churchId }) =>
      tx.entry.createMany({
        data: Array.from({ length: 5_000 }, (_, index) => ({
          id: randomUUID(),
          churchId,
          type: 'INCOME' as const,
          incomeClass: 'OFFERING' as const,
          date: new Date(Date.UTC(2026, 9, 1 + (index % 28))),
          concept: `Ofrenda ${index}`,
          amount: '1000.00',
          fundId: general.id,
          accountId: a.cashId,
          recordedBy: a.treasurerId,
        })),
      }),
    );

    await expect(downloadLedger(db, a.treasurerId, { kinds: ['OFFERING'] }, NOW)).rejects.toThrow(
      'Son 5.001 movimientos; acote las fechas o los filtros para descargar hasta 5.000.',
    );
    await expect(download(a.treasurerId, { kinds: ['OFFERING'], ...NOVEMBER })).resolves.toMatchObject({ rows: [expect.anything()] });
    expect((await auditLog(a.churchId)).filter((entry) => entry.action === 'church.tableDownloaded')).toHaveLength(1);
  });

  it('refuses with the flag off and a church that is not active, and writes nothing', async () => {
    await flags.set(owner, { key: 'table-download', enabled: false, churchId: a.churchId, operator: 'ops' });
    await expect(downloadLedger(db, a.treasurerId, {}, NOW)).rejects.toBeInstanceOf(NotAllowedError);

    const client = await ownerPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.church_id', $1, true)`, [b.churchId]);
      await client.query(`UPDATE churches SET status = 'PENDING' WHERE id = $1`, [b.churchId]);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    await expect(downloadLedger(db, b.pastorId, {}, NOW)).rejects.toThrow('Su iglesia está en revisión: todavía no puede registrar nada.');

    for (const church of [a, b]) {
      expect((await auditLog(church.churchId)).filter((entry) => entry.action === 'church.tableDownloaded')).toEqual([]);
    }
  });
});

describe('printLedger', () => {
  const printed = async (userId: string, filters: Parameters<typeof printLedger>[2] = {}) => {
    const result = await printLedger(db, userId, filters, NOW);
    if (!result.ok) throw new Error(result.error);
    return result.sheet;
  };

  it('gives every movement that meets the filters, oldest first, with the reversals marked and nothing of another church', async () => {
    const { youth } = await scenario(a, 'Alfa');
    await scenario(b, 'Beta');

    const sheet = await printed(a.treasurerId, { ministryId: youth.id, ...NOVEMBER });

    expect(sheet.heading).toEqual([
      'Iglesia A',
      'Libro',
      'Filtros: Jóvenes Alfa · 1 al 30 de noviembre de 2026',
      `Generada el 18 de diciembre de 2026 a las 10:00 a. m. por Tesorero Iglesia A, tesorero · ${ROUTINE + 2} movimientos, de la más vieja a la más reciente.`,
    ]);
    expect(sheet.rows).toHaveLength(ROUTINE + 2);
    expect(sheet.rows.filter((row) => row.title.includes('Beta'))).toEqual([]);
    const days = sheet.rows.map((row) => row.date.split('/').reverse().join('-'));
    expect(days).toEqual([...days].sort());
    expect(days[0]).toBe('2026-11-03');
    expect(sheet.rows.map((row) => row.mark).filter(Boolean)).toEqual(['Anulado el 20 nov 2026', 'Anulación']);
    expect(sheet.balance).toBe(false);
    expect(sheet.note).not.toBeNull();

    const page = await getLedgerPage(db, a.treasurerId, { filters: { ministryId: youth.id, ...NOVEMBER } });
    expect(page.page.total).toBe(sheet.rows.length);
    expect(page.page.rows.length).toBe(30);
  });

  it('says the same as the Excel of the same filters: the rows and the totals', async () => {
    const { youth } = await scenario(a, 'Alfa');
    const filters = { ministryId: youth.id, ...NOVEMBER };

    const sheet = await printed(a.treasurerId, filters);
    const file = await download(a.treasurerId, filters);

    expect(sheet.rows.map((row) => row.title)).toEqual(cell(file, 'Concepto'));
    expect(sheet.heading).toEqual(file.heading);
    const money = (text: string) => centsFromDecimal(text.replace('$', '').replaceAll('.', '') + '.00');
    const at = (header: string) => cents(file.totals[file.headers.indexOf(header)]);
    expect([money(sheet.totals.income), money(sheet.totals.expense)]).toEqual([at('Ingreso'), at('Gasto')]);
    expect(sheet.totals.label).toBe(file.totals[0]);
  });

  it('shows the Saldo of the screen with no filters, and the pastor prints the same rows', async () => {
    await scenario(a, 'Alfa');

    const treasurer = await printed(a.treasurerId, NOVEMBER);
    const pastor = await printed(a.pastorId, NOVEMBER);

    expect(treasurer.balance).toBe(true);
    expect(treasurer.rows.at(-1)!.balance).not.toBeNull();
    expect(pastor.rows).toEqual(treasurer.rows);
    expect(pastor.heading[3]).toContain('por Pastor Iglesia A, pastor');
  });

  it('leaves nothing in the log: seeing the sheet is seeing the screen', async () => {
    await scenario(a, 'Alfa');
    const before = await auditLog(a.churchId);

    await printed(a.treasurerId, { kinds: ['EXPENSE'] });
    await printed(a.pastorId, {});

    expect(await auditLog(a.churchId)).toEqual(before);
    expect(before.some((entry) => entry.action === 'church.tableDownloaded')).toBe(false);
  });

  it('refuses more than 5.000 movements with the message of the Excel, and no sheet', async () => {
    const { general } = await scenario(a, 'Alfa');
    await inChurchOf(db, a.treasurerId, ({ tx, churchId }) =>
      tx.entry.createMany({
        data: Array.from({ length: 5_000 }, (_, index) => ({
          id: randomUUID(),
          churchId,
          type: 'INCOME' as const,
          incomeClass: 'OFFERING' as const,
          date: new Date(Date.UTC(2026, 9, 1 + (index % 28))),
          concept: `Ofrenda ${index}`,
          amount: '1000.00',
          fundId: general.id,
          accountId: a.cashId,
          recordedBy: a.treasurerId,
        })),
      }),
    );

    await expect(printLedger(db, a.treasurerId, { kinds: ['OFFERING'] }, NOW)).resolves.toEqual({
      ok: false,
      error: 'Son 5.001 movimientos; acote las fechas o los filtros para descargar hasta 5.000.',
    });
  });

  it('refuses with the flag off and a church that is not active', async () => {
    await flags.set(owner, { key: 'table-download', enabled: false, churchId: a.churchId, operator: 'ops' });
    await expect(printLedger(db, a.treasurerId, {}, NOW)).rejects.toBeInstanceOf(NotAllowedError);

    const client = await ownerPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.church_id', $1, true)`, [b.churchId]);
      await client.query(`UPDATE churches SET status = 'PENDING' WHERE id = $1`, [b.churchId]);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    await expect(printLedger(db, b.pastorId, {}, NOW)).rejects.toThrow('Su iglesia está en revisión: todavía no puede registrar nada.');
  });
});
