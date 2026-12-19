import { describe, expect, it } from 'vitest';
import type { FundLedgerRow } from './fund-ledger';
import type { FundLedgerFilters } from './fund-ledger-filters';
import {
  DOWNLOAD_LIMIT,
  downloadSnapshot,
  NO_BALANCE_NOTE,
  tableSheet,
  type DownloadContext,
  type FundLedgerDownload,
  type PrintedSheet,
  type TableSheet,
} from './table-download';

const FUND = 'fondo-protemplo';

const row = (id: string, overrides: Partial<FundLedgerRow> = {}): FundLedgerRow => ({
  id,
  source: 'ENTRY',
  type: 'FUND_TRANSFER',
  date: '2026-11-05',
  concept: `Reparto ${id}`,
  amount: 14_200_000n,
  in: 14_200_000n,
  out: null,
  balance: 14_200_000n,
  reconciled: true,
  reversed: false,
  reversible: true,
  reversal: null,
  ...overrides,
});

const outflow = (id: string, cents: bigint, balance: bigint, overrides: Partial<FundLedgerRow> = {}) =>
  row(id, { source: 'OUTFLOW', type: 'OUTFLOW', amount: cents, in: null, out: cents, balance, reconciled: false, reversible: false, ...overrides });

const CONTEXT: DownloadContext = {
  church: { name: 'Casa de Oración Inventada', nit: '900.000.000-1', city: 'Villa Ejemplo' },
  author: { name: 'Lucía Inventada', role: 'TREASURER' },
  at: new Date('2026-12-22T14:40:00Z'),
};

const MEMBERS = [{ id: 'familia', name: 'Familia Inventada' }];

const request = (rows: FundLedgerRow[], filters: FundLedgerFilters = {}, fundName = 'Diezmo de diezmos'): FundLedgerDownload => ({
  table: 'FUND_LEDGER',
  fundId: FUND,
  fundName,
  rows,
  filters,
  members: MEMBERS,
});

function sheetOf(rows: FundLedgerRow[], filters: FundLedgerFilters = {}, fundName?: string): TableSheet {
  const result = tableSheet(request(rows, filters, fundName), 'EXCEL', CONTEXT);
  if (!result.ok) throw new Error(result.error);
  return result.sheet;
}

function printedOf(rows: FundLedgerRow[], filters: FundLedgerFilters = {}, fundName?: string): PrintedSheet {
  const result = tableSheet(request(rows, filters, fundName), 'PRINT', CONTEXT);
  if (!result.ok) throw new Error(result.error);
  return result.sheet;
}

const headers = (sheet: TableSheet) => sheet.columns.map((column) => column.header);
const column = (sheet: TableSheet, header: string) => sheet.rows.map((cells) => cells[headers(sheet).indexOf(header)]);

const NEWEST_FIRST = [
  outflow('o3', 3_000_000n, 11_200_000n, { date: '2026-11-20', concept: 'Cuerdas y parches' }),
  outflow('o2', 4_000_000n, 14_200_000n, { date: '2026-11-06', concept: 'Baterista' }),
  outflow('o1', 6_000_000n, 18_200_000n, { date: '2026-11-06', concept: 'Líder de alabanza' }),
  row('t1', { date: '2026-11-05', concept: 'Reparto de la quincena', balance: 24_200_000n, in: 14_200_000n }),
  row('open', { source: 'OPENING', type: 'OPENING_BALANCE', date: '2026-10-31', concept: 'Saldo inicial', in: 10_000_000n, amount: 10_000_000n, balance: 10_000_000n, reconciled: false, reversible: false }),
];

describe('el encabezado de la descarga del Libro del fondo', () => {
  it('nombra el fondo, los filtros en palabras, quién la generó, cuántos movimientos y en qué orden', () => {
    const sheet = sheetOf(NEWEST_FIRST, { from: '2026-11-01', to: '2026-11-30' });

    expect(sheet.heading).toEqual([
      'Casa de Oración Inventada · NIT 900.000.000-1 · Villa Ejemplo',
      'Libro del fondo Diezmo de diezmos',
      'Filtros: 1 al 30 de noviembre de 2026',
      'Generada el 22 de diciembre de 2026 a las 9:40 a. m. por Lucía Inventada, tesorero · 5 movimientos, de la más vieja a la más reciente.',
    ]);
  });

  it('dice el sentido en palabras antes de las fechas, y «ninguno» sin filtros', () => {
    expect(sheetOf(NEWEST_FIRST, { sides: ['OUT'], from: '2026-11-01', to: '2026-11-30' }).heading[2]).toBe('Filtros: Sale · 1 al 30 de noviembre de 2026');
    expect(sheetOf(NEWEST_FIRST, { sides: ['IN', 'OUT'] }).heading[2]).toBe('Filtros: Entra y sale');
    expect(sheetOf(NEWEST_FIRST).heading[2]).toBe('Filtros: ninguno');
  });

  it('cuenta un solo movimiento en singular', () => {
    expect(sheetOf([row('t1')]).heading[3]).toContain('· 1 movimiento, de la más vieja');
  });
});

describe('el nombre del archivo del Libro del fondo', () => {
  it('es <Iglesia>-<Fondo>-<desde>-a-<hasta>.xlsx', () => {
    expect(sheetOf(NEWEST_FIRST, { from: '2026-01-01', to: '2026-12-31' }).fileName).toBe('Casa-de-Oración-Inventada-Diezmo-de-diezmos-2026-01-01-a-2026-12-31.xlsx');
  });

  it('sin fechas no las lleva, con una sola dice cuál, y unas fechas al revés no cuentan', () => {
    expect(sheetOf(NEWEST_FIRST).fileName).toBe('Casa-de-Oración-Inventada-Diezmo-de-diezmos.xlsx');
    expect(sheetOf(NEWEST_FIRST, { from: '2026-11-01' }).fileName).toBe('Casa-de-Oración-Inventada-Diezmo-de-diezmos-desde-2026-11-01.xlsx');
    expect(sheetOf(NEWEST_FIRST, { to: '2026-11-30' }).fileName).toBe('Casa-de-Oración-Inventada-Diezmo-de-diezmos-hasta-2026-11-30.xlsx');
    expect(sheetOf(NEWEST_FIRST, { from: '2026-11-30', to: '2026-11-01' }).fileName).toBe('Casa-de-Oración-Inventada-Diezmo-de-diezmos.xlsx');
  });

  it('quita del nombre del fondo lo que un archivo no admite', () => {
    expect(sheetOf(NEWEST_FIRST, {}, 'Pro/templo: "etapa 2"').fileName).toBe('Casa-de-Oración-Inventada-Pro-templo-etapa-2.xlsx');
  });
});

describe('las columnas del Excel del Libro del fondo', () => {
  it('traen Fecha, Concepto, Entra, Sale y Saldo, más Tipo, Estado, Miembro y la anulación', () => {
    expect(headers(sheetOf(NEWEST_FIRST))).toEqual(['Fecha', 'Concepto', 'Entra', 'Sale', 'Saldo', 'Tipo', 'Estado', 'Miembro', 'Anulación', 'Motivo de la anulación']);
    expect(sheetOf(NEWEST_FIRST).columns.map((item) => item.kind)).toEqual(['day', 'text', 'pesos', 'pesos', 'pesos', 'text', 'text', 'text', 'text', 'text']);
  });

  it('dejan el Saldo con solo fechas y lo quitan con el filtro de sentido', () => {
    expect(headers(sheetOf(NEWEST_FIRST, { from: '2026-11-01', to: '2026-11-30' }))).toContain('Saldo');
    expect(headers(sheetOf(NEWEST_FIRST, { sides: ['IN'] }))).not.toContain('Saldo');
    expect(headers(sheetOf(NEWEST_FIRST, { sides: ['IN'], from: '2026-11-01' }))).toEqual(['Fecha', 'Concepto', 'Entra', 'Sale', 'Tipo', 'Estado', 'Miembro', 'Anulación', 'Motivo de la anulación']);
  });
});

describe('las filas del Excel del Libro del fondo', () => {
  it('van de la más vieja a la más reciente y, dentro del día, en el orden del libro', () => {
    const sheet = sheetOf(NEWEST_FIRST);

    expect(column(sheet, 'Concepto')).toEqual(['Saldo inicial', 'Reparto de la quincena', 'Líder de alabanza', 'Baterista', 'Cuerdas y parches']);
    expect(column(sheet, 'Saldo')).toEqual([100_000, 242_000, 182_000, 142_000, 112_000]);
  });

  it('ponen la fecha como fecha y los montos como números, Entra o Sale vacío según el sentido', () => {
    const sheet = sheetOf(NEWEST_FIRST);

    expect(column(sheet, 'Fecha')[1]).toEqual(new Date('2026-11-05T00:00:00Z'));
    expect(column(sheet, 'Entra')).toEqual([100_000, 142_000, null, null, null]);
    expect(column(sheet, 'Sale')).toEqual([null, null, 60_000, 40_000, 30_000]);
  });

  it('dicen el tipo con las palabras de la Bitácora y el estado solo de lo que viene del libro', () => {
    const sheet = sheetOf(NEWEST_FIRST);

    expect(column(sheet, 'Tipo')).toEqual(['Saldo inicial', 'Traslado a un fondo', 'Salida', 'Salida', 'Salida']);
    expect(column(sheet, 'Estado')).toEqual([null, 'Conciliado', null, null, null]);
    expect(column(sheetOf([row('t2', { reconciled: false })]), 'Estado')).toEqual(['Pendiente']);
  });

  it('dicen el nombre del miembro cuando el movimiento lo tiene', () => {
    const sheet = sheetOf([row('t1', { memberId: 'familia' }), row('t2')]);

    expect(column(sheet, 'Miembro')).toEqual([null, 'Familia Inventada']);
  });

  it('marcan lo anulado y su anulación, con el motivo', () => {
    const reversed = row('e1', { type: 'EXPENSE', in: null, out: 1_000_000n, reversed: true, reversedOn: '2026-12-05', date: '2026-11-20' });
    const reversal = row('e2', { type: 'REVERSAL', date: '2026-12-05', reversal: { reason: 'Se registró en el fondo equivocado' }, reconciled: false });
    const sheet = sheetOf([reversal, reversed]);

    expect(column(sheet, 'Anulación')).toEqual(['Anulado después', 'Anulación']);
    expect(column(sheet, 'Motivo de la anulación')).toEqual([null, 'Se registró en el fondo equivocado']);
    expect(column(sheet, 'Tipo')).toEqual(['Gasto', 'Anulación']);
  });

  it('sin el Saldo, no deja esa celda en ninguna fila', () => {
    const sheet = sheetOf(NEWEST_FIRST, { sides: ['OUT'] });

    expect(sheet.rows.every((cells) => cells.length === sheet.columns.length)).toBe(true);
  });
});

describe('los totales del Libro del fondo', () => {
  it('suman Entra y Sale en la fila de totales y dejan el Neto en la fila de abajo', () => {
    const sheet = sheetOf(NEWEST_FIRST);

    expect(sheet.sums).toEqual({ income: 24_200_000n, expense: 13_000_000n, net: 11_200_000n });
    expect(sheet.totals).toEqual(['Totales · 5 movimientos', null, 242_000, 130_000, null, null, null, null, null, null]);
    expect(sheet.net).toEqual(['Neto (entra − sale)', null, 112_000, null, null, null, null, null, null, null]);
  });

  it('salen también sin el Saldo', () => {
    const sheet = sheetOf(NEWEST_FIRST, { sides: ['OUT'] });

    expect(sheet.totals.slice(0, 4)).toEqual(['Totales · 5 movimientos', null, 242_000, 130_000]);
    expect(sheet.totals).toHaveLength(sheet.columns.length);
    expect(sheet.net).toHaveLength(sheet.columns.length);
  });
});

describe('la Hoja impresa del Libro del fondo', () => {
  it('trae el encabezado del Excel, el aviso de datos personales y el título corto con el fondo', () => {
    const printed = printedOf(NEWEST_FIRST, { from: '2026-11-01', to: '2026-11-30' });

    expect(printed.layout).toBe('FUND_LEDGER');
    expect(printed.heading).toEqual(sheetOf(NEWEST_FIRST, { from: '2026-11-01', to: '2026-11-30' }).heading);
    expect(printed.church).toBe('Casa de Oración Inventada');
    expect(printed.name).toBe('Libro del fondo');
    expect(printed.short).toBe('Libro del fondo Diezmo de diezmos · 1 al 30 de noviembre de 2026');
    expect(printed.notice).toBe('Documento interno de la iglesia: contiene datos personales');
    expect(printed.count).toBe(5);
  });

  it('el título corto sin filtros es solo el del fondo', () => {
    expect(printedOf(NEWEST_FIRST).short).toBe('Libro del fondo Diezmo de diezmos');
  });

  it('escribe las filas de la más vieja a la más reciente, con Entra, Sale y Saldo y sin Cuenta ni Estado', () => {
    const { rows, balance, note } = printedOf(NEWEST_FIRST);

    expect(balance).toBe(true);
    expect(note).toBeNull();
    expect(rows.map(({ date, title, income, expense, balance: saldo }) => ({ date, title, income, expense, saldo }))).toEqual([
      { date: '31/10/2026', title: 'Saldo inicial', income: '$100.000', expense: null, saldo: '$100.000' },
      { date: '05/11/2026', title: 'Reparto de la quincena', income: '$142.000', expense: null, saldo: '$242.000' },
      { date: '06/11/2026', title: 'Líder de alabanza', income: null, expense: '$60.000', saldo: '$182.000' },
      { date: '06/11/2026', title: 'Baterista', income: null, expense: '$40.000', saldo: '$142.000' },
      { date: '20/11/2026', title: 'Cuerdas y parches', income: null, expense: '$30.000', saldo: '$112.000' },
    ]);
    expect(rows.every((printed) => printed.account === null && printed.status === null && printed.detail === null)).toBe(true);
  });

  it('con el filtro de sentido no lleva Saldo y una línea dice por qué', () => {
    const printed = printedOf(NEWEST_FIRST, { sides: ['OUT'] });

    expect(printed.balance).toBe(false);
    expect(printed.note).toBe(NO_BALANCE_NOTE);
    expect(printed.rows.every((printedRow) => printedRow.balance === null)).toBe(true);
  });

  it('marca lo anulado con el día de la anulación y la anulación', () => {
    const reversed = row('e1', { type: 'EXPENSE', in: null, out: 1_000_000n, reversed: true, reversedOn: '2026-12-05', date: '2026-11-20' });
    const noDay = row('e0', { type: 'EXPENSE', in: null, out: 1_000_000n, reversed: true, date: '2026-11-21' });
    const reversal = row('e2', { type: 'REVERSAL', date: '2026-12-05', reversal: { reason: 'Error' }, reconciled: false });

    expect(printedOf([reversal, noDay, reversed]).rows.map((printedRow) => printedRow.mark)).toEqual(['Anulado el 5 dic 2026', 'Anulado', 'Anulación']);
  });

  it('suma Entra, Sale y el Neto, que puede ser negativo', () => {
    expect(printedOf(NEWEST_FIRST).totals).toEqual({ label: 'Totales · 5 movimientos', income: '$242.000', expense: '$130.000', net: '$112.000' });
    expect(printedOf([outflow('o1', 5_000_000n, -5_000_000n)]).totals.net).toBe('−$50.000');
  });
});

describe('el tope del Libro del fondo', () => {
  const many = (count: number) => Array.from({ length: count }, (_, index) => row(`i${index}`));

  it('con más de 5.000 movimientos rechaza con el mismo mensaje del Libro, en el Excel y en la hoja', () => {
    const error = 'Son 5.001 movimientos; acote las fechas o los filtros para descargar hasta 5.000.';

    expect(tableSheet(request(many(5_001)), 'EXCEL', CONTEXT)).toEqual({ ok: false, error });
    expect(tableSheet(request(many(5_001)), 'PRINT', CONTEXT)).toEqual({ ok: false, error });
  });

  it('arma la hoja con 5.000 movimientos', () => {
    expect(sheetOf(many(DOWNLOAD_LIMIT)).count).toBe(5_000);
  });
});

describe('lo que queda en la Bitácora del Libro del fondo', () => {
  it('son códigos e ids: la tabla, el fondo, el sentido y las fechas', () => {
    expect(downloadSnapshot(request(NEWEST_FIRST, { sides: ['IN'], from: '2026-11-01', to: '2026-11-30' }))).toEqual({
      table: 'FUND_LEDGER',
      fundId: FUND,
      sides: ['IN'],
      from: '2026-11-01',
      to: '2026-11-30',
    });
  });

  it('sin filtros solo dice la tabla y el fondo, y unas fechas al revés no cuentan', () => {
    expect(downloadSnapshot(request([]))).toEqual({ table: 'FUND_LEDGER', fundId: FUND });
    expect(downloadSnapshot(request([], { from: '2026-11-30', to: '2026-11-01' }))).toEqual({ table: 'FUND_LEDGER', fundId: FUND });
  });
});
