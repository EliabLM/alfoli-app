import { describe, expect, it } from 'vitest';
import { LEDGER_SHEET } from './church-export';
import type { LedgerRow } from './ledger';
import type { FilterOptions, LedgerFilters } from './ledger-filters';
import {
  DOWNLOAD_LIMIT,
  downloadSnapshot,
  filtersInWords,
  tableSheet,
  type DownloadContext,
  type PrintedSheet,
  type TableSheet,
} from './table-download';

const GENERAL = 'fondo-general';

const row = (id: string, overrides: Partial<LedgerRow> = {}): LedgerRow => ({
  id,
  type: 'INCOME',
  date: '2026-11-05',
  concept: `Concepto ${id}`,
  fundId: GENERAL,
  fundName: 'General',
  incomeClass: 'OFFERING',
  toFundId: null,
  accountId: 'efectivo',
  accountName: 'Efectivo',
  ministryId: null,
  ministryName: null,
  lineItemId: null,
  lineItemName: null,
  relatedParty: false,
  amount: 10_000_000n,
  transfer: null,
  income: 10_000_000n,
  expense: null,
  net: 10_000_000n,
  memberId: null,
  memberName: null,
  anonymous: false,
  balance: 10_000_000n,
  reconciled: false,
  reversal: null,
  reversed: false,
  reversible: true,
  ...overrides,
});

const expense = (id: string, cents: bigint, overrides: Partial<LedgerRow> = {}) =>
  row(id, { type: 'EXPENSE', incomeClass: null, amount: cents, income: null, expense: cents, net: -cents, ...overrides });

const OPTIONS: FilterOptions = {
  ministries: [{ id: 'jovenes', name: 'Jóvenes' }],
  lineItems: [{ id: 'arriendo', name: 'Arriendo' }],
  members: [{ id: 'familia', name: 'Familia Inventada' }],
  accounts: [
    { id: 'efectivo', name: 'Efectivo', active: true },
    { id: 'nequi', name: 'Nequi del tesorero', active: true },
  ],
};

const CONTEXT: DownloadContext = {
  church: { name: 'Casa de Oración Inventada', nit: '900.000.000-1', city: 'Villa Ejemplo' },
  author: { name: 'Lucía Inventada', role: 'TREASURER' },
  at: new Date('2026-12-22T14:40:00Z'),
};

function sheetOf(rows: LedgerRow[], filters: LedgerFilters = {}, context = CONTEXT): TableSheet {
  const result = tableSheet({ table: 'LEDGER', rows, filters, options: OPTIONS, fundId: GENERAL }, 'EXCEL', context);
  if (!result.ok) throw new Error(result.error);
  return result.sheet;
}

const headers = (sheet: TableSheet) => sheet.columns.map((column) => column.header);
const column = (sheet: TableSheet, header: string) => sheet.rows.map((cells) => cells[headers(sheet).indexOf(header)]);

describe('el encabezado de la descarga de una tabla', () => {
  it('dice la iglesia, la tabla, los filtros en palabras, cuándo y quién la generó, cuántas filas y en qué orden', () => {
    const sheet = sheetOf([expense('e1', 4_000_000n, { ministryId: 'jovenes', ministryName: 'Jóvenes' })], {
      kinds: ['EXPENSE'],
      ministryId: 'jovenes',
      from: '2026-11-01',
      to: '2026-11-30',
    });

    expect(sheet.heading).toEqual([
      'Casa de Oración Inventada · NIT 900.000.000-1 · Villa Ejemplo',
      'Libro',
      'Filtros: Gastos · Jóvenes · 1 al 30 de noviembre de 2026',
      'Generada el 22 de diciembre de 2026 a las 9:40 a. m. por Lucía Inventada, tesorero · 1 movimiento, de la más vieja a la más reciente.',
    ]);
  });

  it('sin filtros lo dice, y sin NIT ni ciudad queda solo el nombre de la iglesia', () => {
    const sheet = sheetOf([row('i1'), row('i2')], {}, {
      ...CONTEXT,
      church: { name: 'Casa de Oración Inventada', nit: null, city: null },
      author: { name: 'Samuel Inventado', role: 'PASTOR' },
    });

    expect(sheet.heading[0]).toBe('Casa de Oración Inventada');
    expect(sheet.heading[2]).toBe('Filtros: ninguno');
    expect(sheet.heading[3]).toMatch(/por Samuel Inventado, pastor · 2 movimientos, de la más vieja a la más reciente\.$/);
  });
});

describe('los filtros en palabras', () => {
  it('nombra cada filtro como lo ofrece la pantalla, en el orden de la barra', () => {
    expect(
      filtersInWords(
        {
          kinds: ['TITHE', 'OFFERING'],
          accountId: 'nequi',
          lineItemId: 'arriendo',
          memberId: 'familia',
          status: 'PENDING',
          from: '2026-11-15',
        },
        OPTIONS,
      ),
    ).toBe('Diezmos y ofrendas · Nequi del tesorero · Arriendo · Familia Inventada · Pendientes · Desde el 15 de noviembre de 2026');
  });

  it('no nombra unas fechas al revés, porque la pantalla tampoco las aplica', () => {
    expect(filtersInWords({ from: '2026-11-30', to: '2026-11-01', status: 'RECONCILED' }, OPTIONS)).toBe('Conciliados');
  });
});

describe('las filas del Libro en Excel', () => {
  it('trae las 16 columnas de la hoja Libro de la copia, más el Saldo sin filtros', () => {
    expect(headers(sheetOf([row('i1')]))).toEqual([...LEDGER_SHEET.columns.map((item) => item.header), 'Saldo']);
  });

  it('muestra el Saldo con solo fechas y lo quita con cualquier otro filtro', () => {
    expect(headers(sheetOf([row('i1')], { from: '2026-11-01', to: '2026-11-30' }))).toContain('Saldo');
    for (const filters of [{ kinds: ['OFFERING'] }, { accountId: 'efectivo' }, { status: 'PENDING' }, { memberId: 'familia' }] as LedgerFilters[]) {
      expect(headers(sheetOf([row('i1')], filters)), JSON.stringify(filters)).toEqual(LEDGER_SHEET.columns.map((item) => item.header));
    }
  });

  it('va de lo más viejo a lo más reciente, con el saldo corrido del libro en cada movimiento', () => {
    const sheet = sheetOf([
      row('i3', { date: '2026-11-20', balance: 30_000_000n }),
      row('i1', { date: '2026-11-02', balance: 10_000_000n }),
      row('i2', { date: '2026-11-10', balance: 20_000_000n }),
    ]);

    expect(column(sheet, 'Concepto')).toEqual(['Concepto i1', 'Concepto i2', 'Concepto i3']);
    expect(column(sheet, 'Fecha')).toEqual([new Date('2026-11-02T00:00:00Z'), new Date('2026-11-10T00:00:00Z'), new Date('2026-11-20T00:00:00Z')]);
    expect(column(sheet, 'Saldo')).toEqual([100_000, 200_000, 300_000]);
  });

  it('marca los anulados y sus anulaciones, con el motivo', () => {
    const sheet = sheetOf([
      expense('e1', 4_000_000n, { reversed: true }),
      row('r1', { type: 'REVERSAL', incomeClass: null, reversal: { reason: 'Recibo repetido' }, income: 4_000_000n, net: 4_000_000n }),
    ]);

    expect(column(sheet, 'Anulación')).toEqual(['Anulado después', 'Anulación']);
    expect(column(sheet, 'Motivo de la anulación')).toEqual([null, 'Recibo repetido']);
  });

  it('pone un traslado entre cuentas en dos líneas, y uno a otro fondo solo con el lado del fondo del libro', () => {
    const sheet = sheetOf([
      row('t1', {
        type: 'ACCOUNT_TRANSFER',
        incomeClass: null,
        amount: 3_000_000n,
        income: null,
        expense: null,
        net: 0n,
        transfer: { toFundName: null, toAccountId: 'nequi', toAccountName: 'Nequi del tesorero' },
      }),
      expense('f1', 6_000_000n, {
        type: 'FUND_TRANSFER',
        toFundId: 'fondo-jovenes',
        transfer: { toFundName: 'Jóvenes', toAccountId: null, toAccountName: null },
      }),
    ]);

    expect(column(sheet, 'Cuenta')).toEqual(['Efectivo', 'Nequi del tesorero', 'Efectivo']);
    expect(column(sheet, 'Neto')).toEqual([-30_000, 30_000, -60_000]);
    expect(column(sheet, 'Fondo')).toEqual(['General', 'General', 'General']);
    expect(column(sheet, 'Hacia')).toEqual(['Nequi del tesorero', null, 'Jóvenes']);
  });

  it('con una cuenta, deja de cada traslado solo el lado de esa cuenta', () => {
    const sheet = sheetOf(
      [
        row('t1', {
          type: 'ACCOUNT_TRANSFER',
          incomeClass: null,
          amount: 3_000_000n,
          income: null,
          expense: null,
          net: 0n,
          transfer: { toFundName: null, toAccountId: 'nequi', toAccountName: 'Nequi del tesorero' },
        }),
      ],
      { accountId: 'nequi' },
    );

    expect(column(sheet, 'Cuenta')).toEqual(['Nequi del tesorero']);
    expect(column(sheet, 'Ingreso')).toEqual([30_000]);
  });

  it('termina con una fila de totales de Ingreso, Gasto y Neto', () => {
    const sheet = sheetOf([row('i1'), expense('e1', 2_500_000n), row('i2', { income: 50n, net: 50n, amount: 50n })]);

    const total = (header: string) => sheet.totals[headers(sheet).indexOf(header)];
    expect(sheet.totals[0]).toBe('Totales · 3 movimientos');
    expect(total('Ingreso')).toBe(100_000.5);
    expect(total('Gasto')).toBe(25_000);
    expect(total('Neto')).toBe(75_000.5);
    expect(total('Saldo')).toBeNull();
    expect(sheet.sums).toEqual({ income: 10_000_050n, expense: 2_500_000n, net: 7_500_050n });
  });
});

describe('el nombre del archivo', () => {
  it('lleva la iglesia, la tabla y las fechas del filtro', () => {
    expect(sheetOf([row('i1')], { from: '2026-11-01', to: '2026-11-30' }).fileName).toBe('Casa-de-Oración-Inventada-Libro-2026-11-01-a-2026-11-30.xlsx');
  });

  it('va sin fechas si no se filtró por fechas, o con la que haya', () => {
    expect(sheetOf([row('i1')], { kinds: ['OFFERING'] }).fileName).toBe('Casa-de-Oración-Inventada-Libro.xlsx');
    expect(sheetOf([row('i1')], { from: '2026-11-01' }).fileName).toBe('Casa-de-Oración-Inventada-Libro-desde-2026-11-01.xlsx');
    expect(sheetOf([row('i1')], { to: '2026-11-30' }).fileName).toBe('Casa-de-Oración-Inventada-Libro-hasta-2026-11-30.xlsx');
  });

  it('quita lo que un sistema de archivos no admite', () => {
    const sheet = sheetOf([row('i1')], {}, { ...CONTEXT, church: { name: 'Iglesia: "Central" / Norte', nit: null, city: null } });
    expect(sheet.fileName).toBe('Iglesia-Central-Norte-Libro.xlsx');
  });
});

describe('el tope de filas', () => {
  const many = (count: number) => Array.from({ length: count }, (_, index) => row(`i${index}`));

  it(`arma la hoja con ${DOWNLOAD_LIMIT} movimientos`, () => {
    expect(sheetOf(many(DOWNLOAD_LIMIT)).count).toBe(5_000);
  });

  it('con uno más no arma nada y pide acotar', () => {
    expect(tableSheet({ table: 'LEDGER', rows: many(5_001), filters: {}, options: OPTIONS }, 'EXCEL', CONTEXT)).toEqual({
      ok: false,
      error: 'Son 5.001 movimientos; acote las fechas o los filtros para descargar hasta 5.000.',
    });
  });
});

describe('lo que queda en la bitácora', () => {
  it('guarda la tabla y los filtros como códigos e ids, sin nombres', () => {
    expect(
      downloadSnapshot({
        table: 'LEDGER',
        rows: [],
        options: OPTIONS,
        filters: { kinds: ['EXPENSE'], ministryId: 'jovenes', memberId: 'familia', status: 'RECONCILED', from: '2026-11-01', to: '2026-11-30' },
      }),
    ).toEqual({
      table: 'LEDGER',
      kinds: ['EXPENSE'],
      ministryId: 'jovenes',
      memberId: 'familia',
      entryStatus: 'RECONCILED',
      from: '2026-11-01',
      to: '2026-11-30',
    });
  });

  it('sin filtros guarda solo la tabla, y unas fechas al revés no cuentan', () => {
    expect(downloadSnapshot({ table: 'LEDGER', rows: [], options: OPTIONS, filters: { from: '2026-11-30', to: '2026-11-01' } })).toEqual({ table: 'LEDGER' });
  });
});

function printedOf(rows: LedgerRow[], filters: LedgerFilters = {}, context = CONTEXT): PrintedSheet {
  const result = tableSheet({ table: 'LEDGER', rows, filters, options: OPTIONS, fundId: GENERAL }, 'PRINT', context);
  if (!result.ok) throw new Error(result.error);
  return result.sheet;
}

describe('la Hoja impresa del Libro', () => {
  it('trae el mismo encabezado que el Excel, más la línea del documento interno', () => {
    const rows = [expense('e1', 4_000_000n, { ministryId: 'jovenes', ministryName: 'Jóvenes' })];
    const filters: LedgerFilters = { kinds: ['EXPENSE'], ministryId: 'jovenes', from: '2026-11-01', to: '2026-11-30' };

    const printed = printedOf(rows, filters);

    expect(printed.heading).toEqual(sheetOf(rows, filters).heading);
    expect(printed.church).toBe('Casa de Oración Inventada');
    expect(printed.name).toBe('Libro');
    expect(printed.short).toBe('Libro · Gastos · Jóvenes · 1 al 30 de noviembre de 2026');
    expect(printed.notice).toBe('Documento interno de la iglesia: contiene datos personales');
    expect(printed.layout).toBe('LEDGER');
  });

  it('sin filtros el título corto es solo la tabla', () => {
    expect(printedOf([row('i1')]).short).toBe('Libro');
  });

  it('lleva la fecha como dd/mm/aaaa, el concepto en dos partes, la cuenta y el estado', () => {
    const [income, paid] = printedOf([
      row('i1', { date: '2026-11-02', concept: 'Ofrenda del culto', reconciled: true }),
      expense('e1', 4_000_000n, {
        date: '2026-11-05',
        concept: 'Arriendo del templo',
        ministryName: 'Administración',
        lineItemName: 'Arriendo',
        accountName: 'Nequi del tesorero',
      }),
    ]).rows;

    expect(income).toMatchObject({ date: '02/11/2026', title: 'Ofrenda del culto', detail: null, account: 'Efectivo', status: 'Conciliado' });
    expect(paid).toMatchObject({ date: '05/11/2026', title: 'Arriendo del templo', detail: 'Administración · Arriendo', account: 'Nequi del tesorero', status: 'Pendiente' });
  });

  it('pone Ministerio y Rubro solo en los gastos, y los que falten no dejan un punto suelto', () => {
    const rows = printedOf([
      row('i1', { ministryName: 'Jóvenes' }),
      expense('e1', 1_000_000n, { ministryName: 'Jóvenes', lineItemName: null }),
      expense('e2', 1_000_000n, { ministryName: null, lineItemName: 'Arriendo' }),
      expense('e3', 1_000_000n),
    ]).rows;

    expect(rows.map((item) => item.detail)).toEqual([null, 'Jóvenes', 'Arriendo', null]);
  });

  it('escribe los montos en pesos, Ingreso y Gasto cada uno en su columna', () => {
    const [income, paid] = printedOf([row('i1', { income: 123_456_700n, amount: 123_456_700n, net: 123_456_700n }), expense('e1', 4_000_000n)]).rows;

    expect([income.income, income.expense]).toEqual(['$1.234.567', null]);
    expect([paid.income, paid.expense]).toEqual([null, '$40.000']);
  });

  it('va de lo más viejo a lo más reciente', () => {
    const rows = printedOf([row('i3', { date: '2026-11-20' }), row('i1', { date: '2026-11-02' }), row('i2', { date: '2026-11-10' })]).rows;

    expect(rows.map((item) => item.title)).toEqual(['Concepto i1', 'Concepto i2', 'Concepto i3']);
  });

  it('marca los anulados con su día y las anulaciones, para leerlas entre paréntesis', () => {
    const rows = printedOf([
      expense('e1', 4_000_000n, { reversed: true, reversedOn: '2026-11-26' }),
      row('r1', { type: 'REVERSAL', incomeClass: null, reversal: { reason: 'Recibo repetido' }, income: 4_000_000n, net: 4_000_000n }),
      expense('e2', 1_000_000n, { reversed: true }),
      row('i1'),
    ]).rows;

    expect(rows.map((item) => item.mark)).toEqual(['Anulado el 26 nov 2026', 'Anulación', 'Anulado', null]);
  });

  it('muestra el Saldo corrido del libro sin filtros o con solo fechas, en la última línea de cada movimiento', () => {
    const rows = [
      row('i2', { date: '2026-11-10', balance: 20_000_000n }),
      row('i1', { date: '2026-11-02', balance: 10_000_000n }),
      row('t1', {
        date: '2026-11-12',
        type: 'ACCOUNT_TRANSFER',
        incomeClass: null,
        amount: 3_000_000n,
        income: null,
        expense: null,
        net: 0n,
        balance: 20_000_000n,
        transfer: { toFundName: null, toAccountId: 'nequi', toAccountName: 'Nequi del tesorero' },
      }),
    ];

    for (const filters of [{}, { from: '2026-11-01', to: '2026-11-30' }]) {
      const printed = printedOf(rows, filters);
      expect(printed.balance).toBe(true);
      expect(printed.note).toBeNull();
      expect(printed.rows.map((item) => item.balance)).toEqual(['$100.000', '$200.000', null, '$200.000']);
    }
  });

  it('con cualquier otro filtro no lleva Saldo y una línea dice por qué', () => {
    for (const filters of [{ kinds: ['OFFERING'] }, { accountId: 'efectivo' }, { status: 'PENDING' }, { memberId: 'familia' }] as LedgerFilters[]) {
      const printed = printedOf([row('i1')], filters);
      expect(printed.balance, JSON.stringify(filters)).toBe(false);
      expect(printed.note).toBe('Sin columna Saldo: con estos filtros un saldo acumulado no significa nada.');
      expect(printed.rows[0].balance).toBeNull();
    }
  });

  it('pone un traslado entre cuentas en dos líneas, con cada cuenta', () => {
    const rows = printedOf([
      row('t1', {
        type: 'ACCOUNT_TRANSFER',
        incomeClass: null,
        amount: 3_000_000n,
        income: null,
        expense: null,
        net: 0n,
        transfer: { toFundName: null, toAccountId: 'nequi', toAccountName: 'Nequi del tesorero' },
      }),
    ]).rows;

    expect(rows.map((item) => [item.account, item.income, item.expense])).toEqual([
      ['Efectivo', null, '$30.000'],
      ['Nequi del tesorero', '$30.000', null],
    ]);
  });

  it('termina con los totales de Ingreso, Gasto y Neto, iguales a los del Excel', () => {
    const rows = [row('i1'), expense('e1', 2_500_000n), row('i2', { income: 50n, net: 50n, amount: 50n })];

    const { totals } = printedOf(rows);

    expect(totals).toEqual({ label: 'Totales · 3 movimientos', income: '$100.000', expense: '$25.000', net: '$75.000' });
    expect(sheetOf(rows).sums).toEqual({ income: 10_000_050n, expense: 2_500_000n, net: 7_500_050n });
  });

  it('con un neto negativo lo dice con el signo', () => {
    expect(printedOf([expense('e1', 2_500_000n)]).totals.net).toBe('\u2212$25.000');
  });

  it('con más de 5.000 movimientos rechaza con el mismo mensaje del Excel y no arma la hoja', () => {
    const many = Array.from({ length: 5_001 }, (_, index) => row(`i${index}`));
    const request = { table: 'LEDGER', rows: many, filters: {}, options: OPTIONS } as const;

    expect(tableSheet(request, 'PRINT', CONTEXT)).toEqual({
      ok: false,
      error: 'Son 5.001 movimientos; acote las fechas o los filtros para descargar hasta 5.000.',
    });
    expect(tableSheet(request, 'PRINT', CONTEXT)).toEqual(tableSheet(request, 'EXCEL', CONTEXT));
  });

  it('arma la hoja con 5.000 movimientos', () => {
    expect(printedOf(Array.from({ length: DOWNLOAD_LIMIT }, (_, index) => row(`i${index}`))).count).toBe(5_000);
  });
});
