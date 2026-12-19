import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { PrintedRow, PrintedSheet } from '@/domain/table-download';
import { LedgerPrintSheet } from './ledger-print-sheet';

afterEach(cleanup);

const line = (extra: Partial<PrintedRow>): PrintedRow => ({
  date: '05/11/2026',
  title: 'Arriendo del templo',
  detail: 'Administración · Arriendo',
  mark: null,
  account: 'Nequi del tesorero',
  status: 'Conciliado',
  income: null,
  expense: '$400.000',
  balance: '$1.200.000',
  ...extra,
});

const SHEET: PrintedSheet = {
  layout: 'LEDGER',
  name: 'Libro',
  church: 'Casa de Oración Inventada',
  short: 'Libro · 1 al 30 de noviembre de 2026',
  heading: [
    'Casa de Oración Inventada · NIT 900.000.000-1 · Villa Ejemplo',
    'Libro',
    'Filtros: 1 al 30 de noviembre de 2026',
    'Generada el 22 de diciembre de 2026 a las 9:40 a. m. por Lucía Inventada, tesorero · 3 movimientos, de la más vieja a la más reciente.',
  ],
  note: null,
  notice: 'Documento interno de la iglesia: contiene datos personales',
  balance: true,
  rows: [
    line({}),
    line({ date: '10/11/2026', title: 'Ofrenda del culto', detail: null, income: '$900.000', expense: null, status: 'Pendiente', account: 'Efectivo', balance: '$2.100.000' }),
    line({ date: '12/11/2026', title: 'Recibo repetido', mark: 'Anulado el 26 nov 2026', expense: '$70.000', balance: null }),
    line({ date: '26/11/2026', title: 'Anulación: Recibo repetido', detail: null, mark: 'Anulación', income: '$70.000', expense: null, balance: '$2.170.000' }),
  ],
  totals: { label: 'Totales · 4 movimientos', income: '$970.000', expense: '$470.000', net: '$500.000' },
  count: 4,
};

const show = (sheet: PrintedSheet = SHEET) => render(<LedgerPrintSheet sheet={sheet} />);
const article = () => screen.getByRole('article', { name: 'Hoja impresa', hidden: true });
const bodyRows = () => within(article()).getAllByRole('row', { hidden: true }).slice(1);
const cells = (row: HTMLElement) => within(row).getAllByRole('cell', { hidden: true }).map((cell) => cell.textContent);

describe('la Hoja impresa del Libro', () => {
  it('abre con la iglesia, la tabla, los filtros en palabras, quién la generó y la línea del documento interno en un recuadro', () => {
    show();

    const header = within(article()).getByRole('banner', { hidden: true });
    expect(header.textContent).toContain('Casa de Oración Inventada · NIT 900.000.000-1 · Villa Ejemplo');
    expect(within(header).getByRole('heading', { name: 'Libro', hidden: true })).toBeTruthy();
    expect(within(header).getByText('Filtros:').tagName).toBe('B');
    expect(header.textContent).toContain('Filtros: 1 al 30 de noviembre de 2026');
    expect(header.textContent).toContain('por Lucía Inventada, tesorero · 3 movimientos, de la más vieja a la más reciente.');
    const notice = within(header).getByText('Documento interno de la iglesia: contiene datos personales');
    expect(notice.className).toContain('border');
  });

  it('lleva las columnas de la pantalla, con Saldo cuando la hoja lo trae', () => {
    show();

    const titles = within(article()).getAllByRole('columnheader', { hidden: true }).map((cell) => cell.textContent);
    expect(titles).toEqual(['Fecha', 'Concepto', 'Cuenta', 'Estado', 'Ingreso', 'Gasto', 'Saldo']);
    expect(cells(bodyRows()[0])).toEqual(['05/11/2026', 'Arriendo del templo · Administración · Arriendo', 'Nequi del tesorero', 'Conciliado', '', '$400.000', '$1.200.000']);
    expect(cells(bodyRows()[1])).toEqual(['10/11/2026', 'Ofrenda del culto', 'Efectivo', 'Pendiente', '$900.000', '', '$2.100.000']);
  });

  it('pone el concepto en negrilla y las marcas entre paréntesis y en cursiva', () => {
    show();

    const [paid, , reversed, reversal] = bodyRows();
    expect(within(paid).getByText('Arriendo del templo').tagName).toBe('B');
    const mark = within(reversed).getByText('(Anulado el 26 nov 2026)');
    expect(mark.tagName).toBe('I');
    expect(within(reversal).getByText('(Anulación)').tagName).toBe('I');
  });

  it('sin Saldo quita la columna y dice por qué en una línea en cursiva', () => {
    show({
      ...SHEET,
      balance: false,
      note: 'Sin columna Saldo: con estos filtros un saldo acumulado no significa nada.',
      rows: SHEET.rows.map((row) => ({ ...row, balance: null })),
    });

    const titles = within(article()).getAllByRole('columnheader', { hidden: true }).map((cell) => cell.textContent);
    expect(titles).toEqual(['Fecha', 'Concepto', 'Cuenta', 'Estado', 'Ingreso', 'Gasto']);
    expect(cells(bodyRows()[0])).toHaveLength(6);
    expect(within(article()).getByText('Sin columna Saldo: con estos filtros un saldo acumulado no significa nada.').tagName).toBe('I');
  });

  it('termina con la fila de totales en negrilla y el Neto debajo', () => {
    show();

    const rows = bodyRows();
    const totals = rows[rows.length - 2];
    expect(cells(totals)).toEqual(['Totales · 4 movimientos', '$970.000', '$470.000', '']);
    expect(totals.className).toContain('font-bold');
    expect(rows[rows.length - 1].textContent).toBe('Neto (ingresos − gastos): $500.000');
    expect(rows[rows.length - 1].className).toContain('font-bold');
  });

  it('repite los títulos de las columnas en cada página y no lleva espacios para firmas', () => {
    show();

    expect(article().querySelector('thead')).not.toBeNull();
    expect(within(article()).queryByText(/Firma/i)).toBeNull();
    expect(article().querySelector('tfoot')).toBeNull();
  });

  it('se ve solo al imprimir, y dice el encabezado corto «· sigue» y el pie con la página en las reglas de la hoja', () => {
    show();

    expect(article().className).toContain('hidden');
    expect(article().className).toContain('print:block');
    const rules = article().querySelector('style')!.textContent!;
    expect(rules).toContain('"Libro · 1 al 30 de noviembre de 2026 · sigue"');
    expect(rules).toContain('"Casa de Oración Inventada · Libro · 1 al 30 de noviembre de 2026"');
    expect(rules).toContain('counter(page)');
    expect(rules).toContain('counter(pages)');
    expect(rules).toMatch(/@page :first\s*{[^}]*@top-left\s*{\s*content:\s*none/);
  });

  it('no deja que un nombre con comillas rompa las reglas de la hoja', () => {
    show({ ...SHEET, church: 'Iglesia "Central" \\ Norte' });

    expect(article().querySelector('style')!.textContent).toContain('"Iglesia \\"Central\\" \\\\ Norte · Libro · 1 al 30 de noviembre de 2026"');
  });
});

const FUND_ROW = (extra: Partial<PrintedRow>): PrintedRow => ({
  date: '05/11/2026',
  title: 'Reparto de la quincena',
  detail: null,
  mark: null,
  account: null,
  status: null,
  income: '$142.000',
  expense: null,
  balance: '$242.000',
  ...extra,
});

const FUND_SHEET: PrintedSheet = {
  layout: 'FUND_LEDGER',
  name: 'Libro del fondo',
  church: 'Casa de Oración Inventada',
  short: 'Libro del fondo Diezmo de diezmos · 1 de noviembre al 31 de diciembre de 2026',
  heading: [
    'Casa de Oración Inventada · NIT 900.000.000-1 · Villa Ejemplo',
    'Libro del fondo Diezmo de diezmos',
    'Filtros: 1 de noviembre al 31 de diciembre de 2026',
    'Generada el 22 de diciembre de 2026 a las 9:40 a. m. por Lucía Inventada, tesorero · 3 movimientos, de la más vieja a la más reciente.',
  ],
  note: null,
  notice: 'Documento interno de la iglesia: contiene datos personales',
  balance: true,
  rows: [
    FUND_ROW({}),
    FUND_ROW({ date: '06/11/2026', title: 'Líder de alabanza', income: null, expense: '$60.000', balance: '$182.000', mark: 'Anulado el 7 dic 2026' }),
    FUND_ROW({ date: '07/12/2026', title: 'Anulación: Líder de alabanza', income: '$60.000', expense: null, balance: '$242.000', mark: 'Anulación' }),
  ],
  totals: { label: 'Totales · 3 movimientos', income: '$202.000', expense: '$60.000', net: '$142.000' },
  count: 3,
};

describe('la Hoja impresa del Libro del fondo', () => {
  it('abre con el fondo en el título y el mismo encabezado del Libro', () => {
    show(FUND_SHEET);

    const header = within(article()).getByRole('banner', { hidden: true });
    expect(within(header).getByRole('heading', { name: 'Libro del fondo Diezmo de diezmos', hidden: true })).toBeTruthy();
    expect(header.textContent).toContain('Casa de Oración Inventada · NIT 900.000.000-1 · Villa Ejemplo');
    expect(header.textContent).toContain('Filtros: 1 de noviembre al 31 de diciembre de 2026');
    expect(within(header).getByText('Documento interno de la iglesia: contiene datos personales').className).toContain('border');
  });

  it('lleva Fecha, Concepto, Entra, Sale y Saldo, sin Cuenta ni Estado', () => {
    show(FUND_SHEET);

    const titles = within(article()).getAllByRole('columnheader', { hidden: true }).map((cell) => cell.textContent);
    expect(titles).toEqual(['Fecha', 'Concepto', 'Entra', 'Sale', 'Saldo']);
    expect(cells(bodyRows()[0])).toEqual(['05/11/2026', 'Reparto de la quincena', '$142.000', '', '$242.000']);
    expect(cells(bodyRows()[1])).toEqual(['06/11/2026', 'Líder de alabanza (Anulado el 7 dic 2026)', '', '$60.000', '$182.000']);
  });

  it('pone el concepto en negrilla y las marcas entre paréntesis y en cursiva', () => {
    show(FUND_SHEET);

    const [, reversed, reversal] = bodyRows();
    expect(within(reversed).getByText('Líder de alabanza').tagName).toBe('B');
    expect(within(reversed).getByText('(Anulado el 7 dic 2026)').tagName).toBe('I');
    expect(within(reversal).getByText('(Anulación)').tagName).toBe('I');
  });

  it('sin Saldo quita la columna y dice por qué en una línea en cursiva', () => {
    show({
      ...FUND_SHEET,
      balance: false,
      note: 'Sin columna Saldo: con estos filtros un saldo acumulado no significa nada.',
      rows: FUND_SHEET.rows.map((row) => ({ ...row, balance: null })),
    });

    const titles = within(article()).getAllByRole('columnheader', { hidden: true }).map((cell) => cell.textContent);
    expect(titles).toEqual(['Fecha', 'Concepto', 'Entra', 'Sale']);
    expect(cells(bodyRows()[0])).toHaveLength(4);
    expect(within(article()).getByText('Sin columna Saldo: con estos filtros un saldo acumulado no significa nada.').tagName).toBe('I');
  });

  it('termina con los totales Entra y Sale en negrilla y el Neto (entra − sale) debajo', () => {
    show(FUND_SHEET);

    const rows = bodyRows();
    const totals = rows[rows.length - 2];
    expect(cells(totals)).toEqual(['Totales · 3 movimientos', '$202.000', '$60.000', '']);
    expect(totals.className).toContain('font-bold');
    expect(rows[rows.length - 1].textContent).toBe('Neto (entra − sale): $142.000');
  });

  it('dice el fondo en el encabezado corto y en el pie, y no lleva espacios para firmas', () => {
    show(FUND_SHEET);

    const rules = article().querySelector('style')!.textContent!;
    expect(rules).toContain('"Libro del fondo Diezmo de diezmos · 1 de noviembre al 31 de diciembre de 2026 · sigue"');
    expect(within(article()).queryByText(/Firma/i)).toBeNull();
  });
});
