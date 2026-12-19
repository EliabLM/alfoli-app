import { randomUUID } from 'node:crypto';
import { PassThrough, type Readable } from 'node:stream';
import ExcelJS from 'exceljs';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { EXPORT_SHEETS } from '@/domain/church-export';
import { centsFromDecimal } from '@/domain/money';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { churchFileName, exportChurch, writeChurchWorkbook } from './church-export';
import { createDb } from './db';
import { enterChurch } from './tenancy';
import {
  closeReconciliation,
  createFund,
  createLineItem,
  createMember,
  createMinistry,
  getAccountCatalog,
  getFundsOverview,
  getLedger,
  listAuditLog,
  listFunds,
  NotAllowedError,
  openReconciliation,
  recordAccountTransfer,
  recordExpense,
  recordIncome,
  recordOutflow,
  listLineItems,
  reverseEntry,
  saveDistribution,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

let a: Church;
let b: Church;

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

const NOW = new Date('2026-12-18T15:00:00Z');

async function read(body: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of body) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

async function open(file: Buffer): Promise<ExcelJS.Workbook> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(file as unknown as ArrayBuffer);
  return book;
}

async function download(userId: string, now = NOW): Promise<{ fileName: string; book: ExcelJS.Workbook }> {
  const { fileName, body } = await exportChurch(db, userId, now);
  return { fileName, book: await open(await read(body)) };
}

const table = (book: ExcelJS.Workbook, name: string): unknown[][] => {
  const rows: unknown[][] = [];
  book.getWorksheet(name)!.eachRow((row) => rows.push((row.values as unknown[]).slice(1)));
  return rows;
};

const body = (book: ExcelJS.Workbook, name: string) => table(book, name).slice(1);

const columnOf = (name: string, header: string) =>
  EXPORT_SHEETS.find((sheet) => sheet.name === name)!.columns.findIndex((column) => column.header === header);

const cents = (value: unknown): bigint => centsFromDecimal((value as number).toFixed(2));

const everyText = (book: ExcelJS.Workbook): string[] =>
  book.worksheets.flatMap((sheet) => table(book, sheet.name).flat().filter((cell): cell is string => typeof cell === 'string'));

type Scenario = { church: Church; tag: string };

async function scenario({ church, tag }: Scenario) {
  const funds = await listFunds(db, church.treasurerId);
  const general = funds.find((fund) => fund.kind === 'GENERAL')!;
  const titheOfTithes = funds.find((fund) => fund.kind === 'TITHE_OF_TITHES')!;
  const member = await createMember(db, church.treasurerId, { name: `Familia ${tag}`, type: 'FAMILY' });
  const ministry = await createMinistry(db, church.treasurerId, { name: `Alabanza ${tag}` });
  const lineItem = await createLineItem(db, church.treasurerId, { name: `Servicios ${tag}` });
  const building = await createFund(db, church.treasurerId, { name: `Protemplo ${tag}` });
  const tithe = await recordIncome(db, church.treasurerId, {
    date: '2026-12-04',
    concept: '',
    amount: '1.000.000',
    fundId: general.id,
    incomeClass: 'TITHE',
    accountId: church.cashId,
    memberId: member.id,
  });
  const meeting = await openReconciliation(db, church.treasurerId, new Date('2026-12-06T20:00:00Z'));
  await closeReconciliation(db, church.treasurerId, { reconciliationId: meeting.id, attendeeIds: [church.treasurerId, church.pastorId] });
  await reverseEntry(db, church.treasurerId, tithe.id, { reason: `Duplicado ${tag}` }, new Date('2026-12-08T15:00:00Z'));
  await recordIncome(db, church.treasurerId, {
    date: '2026-12-09',
    concept: `Ofrenda ${tag}`,
    amount: '250.000',
    fundId: general.id,
    incomeClass: 'OFFERING',
    accountId: church.cashId,
  });
  await recordExpense(db, church.treasurerId, {
    date: '2026-12-10',
    concept: `Recibo ${tag}`,
    amount: '40.000',
    fundId: general.id,
    accountId: church.nequiId,
    ministryId: ministry.id,
    lineItemId: lineItem.id,
    relatedParty: false,
  });
  await recordAccountTransfer(db, church.treasurerId, {
    date: '2026-12-11',
    concept: 'Traslado entre cuentas',
    amount: '30.000',
    fundId: general.id,
    fromAccountId: church.cashId,
    toAccountId: church.nequiId,
  });
  await recordOutflow(db, church.treasurerId, titheOfTithes.id, { date: '2026-12-12', concept: `Pasajes ${tag}`, amount: '60.000' });
  return { general, titheOfTithes, building, member, ministry, lineItem, tithe, meeting };
}

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
});

describe('exportChurch', () => {
  it('gives the treasurer a file named after the church and the date, with every sheet', async () => {
    await scenario({ church: a, tag: 'Alfa' });

    const { fileName, book } = await download(a.treasurerId);

    expect(fileName).toBe('Iglesia-A-2026-12-18.xlsx');
    expect(book.worksheets.map((sheet) => sheet.name)).toEqual(EXPORT_SHEETS.map((sheet) => sheet.name));
    for (const sheet of EXPORT_SHEETS) {
      expect(table(book, sheet.name)[0], sheet.name).toEqual(sheet.columns.map((column) => column.header));
    }
  });

  it('gives the pastor the same file, and the download is in the log with who made it', async () => {
    await scenario({ church: a, tag: 'Alfa' });

    const treasurer = await download(a.treasurerId);
    const pastor = await download(a.pastorId);

    expect(body(pastor.book, 'Libro')).toEqual(body(treasurer.book, 'Libro'));
    const downloads = (await auditLog(a.churchId)).filter((entry) => entry.action === 'church.exported');
    expect(downloads).toEqual([
      { userId: a.treasurerId, action: 'church.exported', entity: 'Church', entityId: a.churchId, before: null, after: null },
      { userId: a.pastorId, action: 'church.exported', entity: 'Church', entityId: a.churchId, before: null, after: null },
    ]);
    const screen = await listAuditLog(db, a.pastorId);
    expect(screen.rows[0]).toMatchObject({ action: 'church.exported', label: { badge: 'Descargó la copia en Excel' }, who: { name: 'Pastor Iglesia A', role: 'PASTOR' } });
  });

  it('puts every movement in the sheet Libro, the reversed ones marked, and its sum matches the book of the app', async () => {
    await scenario({ church: a, tag: 'Alfa' });

    const { book } = await download(a.treasurerId);

    const rows = body(book, 'Libro');
    const [concept, type, net, income, expense, state, reversal, reason] = ['Concepto', 'Tipo', 'Neto', 'Ingreso', 'Gasto', 'Conciliación', 'Anulación', 'Motivo de la anulación'].map(
      (header) => columnOf('Libro', header),
    );
    const marks = rows.map((row) => [row[type], row[state], row[reversal] ?? null, row[reason] ?? null]);
    expect(marks).toEqual(
      expect.arrayContaining([
        ['Diezmo', 'Conciliado', 'Anulado después', null],
        ['Anulación', 'Pendiente', 'Anulación', 'Duplicado Alfa'],
        ['Ofrenda', 'Pendiente', null, null],
        ['Gasto', 'Pendiente', null, null],
        ['Traslado entre cuentas', 'Pendiente', null, null],
      ]),
    );
    expect(rows.some((row) => row[concept] === 'Recibo Alfa')).toBe(true);
    const sheetTotal = rows.reduce((sum, row) => sum + cents(row[net]), 0n);
    const incomes = rows.reduce((sum, row) => sum + (row[income] === undefined ? 0n : cents(row[income])), 0n);
    const expenses = rows.reduce((sum, row) => sum + (row[expense] === undefined ? 0n : cents(row[expense])), 0n);
    expect(incomes - expenses).toBe(sheetTotal);
    const appBook = await getLedger(db, a.treasurerId);
    const overview = await getFundsOverview(db, a.treasurerId);
    const outflows = 6_000_000n;
    expect(sheetTotal).toBe(appBook.total + overview.total + outflows);
    expect(typeof rows[0][net]).toBe('number');
  });

  it('gives every transfer its amount, one line for each side, and the sheet Totales reaches the same number', async () => {
    const { general, building } = await scenario({ church: a, tag: 'Alfa' });
    await recordIncome(db, a.treasurerId, {
      date: '2026-12-13',
      concept: '',
      amount: '500.000',
      fundId: general.id,
      incomeClass: 'TITHE',
      accountId: a.cashId,
      anonymous: true,
    });
    const second = await openReconciliation(db, a.treasurerId, new Date('2026-12-17T20:00:00Z'));
    const items = new Map((await listLineItems(db, a.treasurerId)).map((item) => [item.name, item.id]));
    const line = (name: string, amount: string) => ({
      id: randomUUID(),
      lineItemId: items.get(name)!,
      concept: '',
      ministryId: null,
      parts: [{ accountId: a.cashId, amount }],
    });
    await saveDistribution(db, a.treasurerId, {
      reconciliationId: second.id,
      lines: [line('Diezmo de diezmos', '50.000'), line(building.name, '20.000')],
    });
    await closeReconciliation(db, a.treasurerId, { reconciliationId: second.id, attendeeIds: [a.treasurerId] });
    const toBuilding = (await getLedger(db, a.treasurerId)).rows.find((row) => row.transfer?.toFundName === building.name)!;
    await reverseEntry(db, a.treasurerId, toBuilding.id, { reason: 'Se trasladó de más' }, new Date('2026-12-17T22:00:00Z'));
    const accounts = new Map((await getAccountCatalog(db, a.treasurerId)).accounts.map((account) => [account.id, account.name]));

    const { book } = await download(a.treasurerId);

    const rows = body(book, 'Libro');
    const [type, fund, account, income, expense, net, concept] = ['Tipo', 'Fondo', 'Cuenta', 'Ingreso', 'Gasto', 'Neto', 'Concepto'].map((header) =>
      columnOf('Libro', header),
    );
    const pesos = (value: unknown) => (value === undefined || value === null ? null : cents(value));
    const transfers = rows.filter((row) => row[type] === 'Traslado a un fondo' || row[type] === 'Traslado entre cuentas');
    expect(transfers.every((row) => pesos(row[income]) !== null || pesos(row[expense]) !== null)).toBe(true);

    const betweenAccounts = rows
      .filter((row) => row[type] === 'Traslado entre cuentas')
      .map((row) => [row[account], pesos(row[income]), pesos(row[expense]), cents(row[net])]);
    expect(betweenAccounts).toEqual([
      [accounts.get(a.cashId), null, 3_000_000n, -3_000_000n],
      [accounts.get(a.nequiId), 3_000_000n, null, 3_000_000n],
    ]);
    const reason = columnOf('Libro', 'Motivo de la anulación');
    const toFund = (kind: string) =>
      rows
        .filter((row) => row[type] === kind && (kind === 'Anulación' ? row[reason] === 'Se trasladó de más' : row[concept] === toBuilding.concept))
        .map((row) => [row[fund], pesos(row[income]), pesos(row[expense]), cents(row[net])]);
    expect(toFund('Traslado a un fondo')).toEqual([
      [general.name, null, 2_000_000n, -2_000_000n],
      [building.name, 2_000_000n, null, 2_000_000n],
    ]);
    expect(toFund('Anulación')).toEqual([
      [building.name, null, 2_000_000n, -2_000_000n],
      [general.name, 2_000_000n, null, 2_000_000n],
    ]);

    const sheetTotal = rows.reduce((sum, row) => sum + cents(row[net]), 0n);
    const incomes = rows.reduce((sum, row) => sum + (pesos(row[income]) ?? 0n), 0n);
    const expenses = rows.reduce((sum, row) => sum + (pesos(row[expense]) ?? 0n), 0n);
    expect(incomes - expenses).toBe(sheetTotal);
    const appBook = await getLedger(db, a.treasurerId);
    const overview = await getFundsOverview(db, a.treasurerId);
    const outflows = body(book, 'Salidas').reduce((sum, row) => sum + cents(row[columnOf('Salidas', 'Monto')]), 0n);
    expect(outflows).toBe(6_000_000n);
    expect(sheetTotal).toBe(appBook.total + overview.total + outflows);

    const totals = new Map(body(book, 'Totales').map((row) => [row[0] as string, cents(row[1])]));
    expect(totals.get('Saldo de los fondos')).toBe(appBook.total + overview.total);
    expect(totals.get('Salidas de los fondos')).toBe(outflows);
    expect(totals.get('Suma de la columna Neto del Libro')).toBe(sheetTotal);
  });

  it('writes the funds with their balance as the app shows it, and the rest of the sheets', async () => {
    const { titheOfTithes } = await scenario({ church: a, tag: 'Alfa' });

    const { book } = await download(a.treasurerId);

    const appBook = await getLedger(db, a.treasurerId);
    const overview = await getFundsOverview(db, a.treasurerId);
    const balance = columnOf('Fondos', 'Saldo');
    const funds = new Map(body(book, 'Fondos').map((row) => [row[0] as string, cents(row[balance])]));
    expect(funds.get('General')).toBe(appBook.total);
    expect(funds.get(titheOfTithes.name)).toBe(overview.funds.find((fund) => fund.id === titheOfTithes.id)!.balance);
    expect(funds.get('Protemplo Alfa')).toBe(0n);

    expect(body(book, 'Miembros').map((row) => row.slice(0, 3))).toEqual([['Familia Alfa', 'Familia', 'Activo']]);
    expect(body(book, 'Ministerios').map((row) => row[0])).toContain('Alabanza Alfa');
    expect(body(book, 'Rubros').map((row) => row[0])).toContain('Servicios Alfa');
    const catalog = await getAccountCatalog(db, a.treasurerId);
    expect(body(book, 'Cuentas').map((row) => [row[0], cents(row[columnOf('Cuentas', 'Saldo')])])).toEqual(
      catalog.accounts.map((account) => [account.name, account.balance]),
    );
    expect(body(book, 'Salidas').map((row) => [row[0], row[2], row[3]])).toEqual([[titheOfTithes.name, 'Pasajes Alfa', 60000]]);
    const reconciliations = body(book, 'Conciliaciones');
    expect(reconciliations).toHaveLength(1);
    expect(reconciliations[0][columnOf('Conciliaciones', 'Estado')]).toBe('Cerrada');
    expect(reconciliations[0][columnOf('Conciliaciones', 'Presentes')]).toBe('Pastor Iglesia A, Tesorero Iglesia A');
  });

  it('reads the log in Spanish with the same words as the screen, newest first, hours in Bogotá', async () => {
    await scenario({ church: a, tag: 'Alfa' });

    const { book } = await download(a.treasurerId);

    const screen = await listAuditLog(db, a.treasurerId, { size: 100 });
    const rows = body(book, 'Bitácora');
    const [thisDownload, ...read] = screen.rows;
    expect(thisDownload.action).toBe('church.exported');
    expect(rows).toHaveLength(read.length);
    expect(rows.map((row) => row[columnOf('Bitácora', 'Qué hizo')])).toEqual(read.map((row) => row.label.badge));
    expect(rows.map((row) => row[columnOf('Bitácora', 'Sobre qué')])).toEqual(read.map((row) => row.what));
    const stored = await asApp({ churchId: a.churchId }, async (client) =>
      (await client.query(`SELECT max(created_at) AS at FROM audit_logs WHERE action <> 'church.exported'`)).rows,
    );
    const latest = rows[0][columnOf('Bitácora', 'Fecha y hora')] as Date;
    expect(latest.getTime()).toBe((stored[0].at as Date).getTime() - 5 * 60 * 60 * 1000);
    expect(rows.flat().filter((cell) => typeof cell === 'string' && /^[a-z]+\.[a-zA-Z]+$/.test(cell))).toEqual([]);
  });

  it('brings nothing of another church in any sheet', async () => {
    await scenario({ church: a, tag: 'Alfa' });
    await scenario({ church: b, tag: 'Beta' });
    await download(b.treasurerId);

    const first = await download(a.treasurerId);
    const second = await download(b.treasurerId);

    const textsOfA = everyText(first.book);
    expect(textsOfA.filter((text) => /Beta|Iglesia B/.test(text))).toEqual([]);
    expect(textsOfA.some((text) => text.includes('Alfa'))).toBe(true);
    const textsOfB = everyText(second.book);
    expect(textsOfB.filter((text) => /Alfa|Iglesia A/.test(text))).toEqual([]);
    expect(textsOfB.some((text) => text.includes('Beta'))).toBe(true);
    for (const sheet of EXPORT_SHEETS) {
      if (['Bitácora', 'Cuentas', 'Fondos', 'Ministerios', 'Rubros'].includes(sheet.name)) continue;
      expect(body(first.book, sheet.name).length, sheet.name).toBe(body(second.book, sheet.name).length);
    }
    expect(body(first.book, 'Bitácora').length).toBeGreaterThan(0);
  });

  it('does not depend on the flag: the service serves a church that has none turned on', async () => {
    const rows = await asApp({ churchId: a.churchId }, async (client) => (await client.query(`SELECT count(*)::int AS flags FROM church_feature_flags`)).rows);

    expect(rows[0].flags).toBe(0);
    await expect(download(a.treasurerId)).resolves.toMatchObject({ fileName: 'Iglesia-A-2026-12-18.xlsx' });
  });

  it('refuses a church that is not active, and writes nothing in its log', async () => {
    const setStatus = async (churchId: string, status: string) => {
      const client = await ownerPool.connect();
      try {
        await client.query('BEGIN');
        await client.query(`SELECT set_config('app.church_id', $1, true)`, [churchId]);
        await client.query(`UPDATE churches SET status = $2::"ChurchStatus" WHERE id = $1`, [churchId, status]);
        await client.query('COMMIT');
      } finally {
        client.release();
      }
    };

    await setStatus(a.churchId, 'PENDING');
    await expect(exportChurch(db, a.treasurerId, NOW)).rejects.toThrow('Su iglesia está en revisión: todavía no puede registrar nada.');
    await expect(exportChurch(db, a.pastorId, NOW)).rejects.toBeInstanceOf(NotAllowedError);
    await setStatus(a.churchId, 'WITHDRAWN');
    await expect(exportChurch(db, a.treasurerId, NOW)).rejects.toThrow('Esta iglesia ya no usa Alfolí.');

    expect((await auditLog(a.churchId)).filter((entry) => entry.action === 'church.exported')).toEqual([]);
  });

  it('refuses a user without a church', async () => {
    const userId = randomUUID();
    await appPool.query(
      `INSERT INTO users (id, name, email, email_verified, created_at, updated_at) VALUES ($1, 'Sin iglesia', $2, false, now(), now())`,
      [userId, `${userId}@ejemplo.test`],
    );

    await expect(exportChurch(db, userId, NOW)).rejects.toBeInstanceOf(NotAllowedError);
  });
});

describe('writeChurchWorkbook', () => {
  async function inside<T>(churchId: string, work: (tx: Parameters<typeof enterChurch>[0]) => Promise<T>): Promise<T> {
    return db.$transaction(async (tx) => {
      await enterChurch(tx, churchId);
      return work(tx);
    });
  }

  it('serves a withdrawn church for the command that retires it, with no user and no log entry', async () => {
    await scenario({ church: a, tag: 'Alfa' });
    const client = await ownerPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.church_id', $1, true)`, [a.churchId]);
      await client.query(`UPDATE churches SET status = 'WITHDRAWN' WHERE id = $1`, [a.churchId]);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    const before = (await auditLog(a.churchId)).length;

    const sink = new PassThrough();
    const written = read(sink);
    const fileName = await inside(a.churchId, async (tx) => {
      await writeChurchWorkbook(tx, a.churchId, sink);
      return churchFileName(tx, a.churchId, NOW);
    });
    const book = await open(await written);

    expect(fileName).toBe('Iglesia-A-2026-12-18.xlsx');
    expect(book.worksheets.map((sheet) => sheet.name)).toEqual(EXPORT_SHEETS.map((sheet) => sheet.name));
    expect(body(book, 'Libro').length).toBeGreaterThan(0);
    expect((await auditLog(a.churchId)).length).toBe(before);
  });

  it('refuses to write a church that the transaction did not enter', async () => {
    await scenario({ church: b, tag: 'Beta' });
    await scenario({ church: a, tag: 'Alfa' });

    const sink = new PassThrough();
    sink.resume();

    await expect(inside(a.churchId, (tx) => writeChurchWorkbook(tx, b.churchId, sink))).rejects.toThrow();
  });
});

describe('a big church', () => {
  it('prepares about five thousand movements and as many log entries in a reasonable time', async () => {
    const { general } = await scenario({ church: a, tag: 'Alfa' });
    await asApp({ churchId: a.churchId }, async (client) => {
      await client.query(
        `INSERT INTO entries (id, church_id, type, date, concept, amount, fund_id, income_class, account_id, recorded_by)
         SELECT gen_random_uuid(), $1, 'INCOME', date '2026-01-01' + (n % 300), 'Ofrenda ' || n, 1000 + n, $2, 'OFFERING', $3, $4
         FROM generate_series(1, 5000) AS n`,
        [a.churchId, general.id, a.cashId, a.treasurerId],
      );
      await client.query(
        `INSERT INTO audit_logs (id, church_id, user_id, action, entity, entity_id, after)
         SELECT gen_random_uuid(), $1, $2, 'entry.created', 'Entry', gen_random_uuid(),
                jsonb_build_object('type', 'INCOME', 'concept', 'Ofrenda ' || n, 'amount', (1000 + n)::text)
         FROM generate_series(1, 5000) AS n`,
        [a.churchId, a.treasurerId],
      );
    });

    const started = performance.now();
    const { body: stream } = await exportChurch(db, a.treasurerId, NOW);
    const file = await read(stream);
    const seconds = (performance.now() - started) / 1000;
    const book = await open(file);

    console.log(`export of 5000 movements and 5000 log entries: ${seconds.toFixed(2)} s, ${(file.length / 1024).toFixed(0)} KiB`);
    expect(body(book, 'Libro').length).toBeGreaterThanOrEqual(5000);
    expect(body(book, 'Bitácora').length).toBeGreaterThanOrEqual(5000);
    expect(seconds).toBeLessThan(10);
  });
});
