import { describe, expect, it } from 'vitest';
import type { MemberFilters } from './member-filters';
import {
  DOWNLOAD_LIMIT,
  downloadSnapshot,
  PRINT_NOTICE,
  tableSheet,
  type DownloadContext,
  type MemberDownloadRow,
  type MembersDownload,
  type PrintedMembersSheet,
  type TableSheet,
} from './table-download';

const member = (id: string, name: string, overrides: Partial<MemberDownloadRow> = {}): MemberDownloadRow => ({
  id,
  name,
  type: 'PERSON',
  active: true,
  claimSince: null,
  titheCount: 0,
  lastTitheOn: null,
  total: 0n,
  ...overrides,
});

const CONTEXT: DownloadContext = {
  church: { name: 'Casa de Oración Inventada', nit: '900.000.000-1', city: 'Villa Ejemplo' },
  author: { name: 'Lucía Inventada', role: 'TREASURER' },
  at: new Date('2026-12-22T14:40:00Z'),
};

const ROWS: MemberDownloadRow[] = [
  member('a', 'Ana Inventada', { titheCount: 5, lastTitheOn: '2026-12-16', total: 42_000_000n }),
  member('b', 'Familia Rincón Inventada', { type: 'FAMILY', titheCount: 6, lastTitheOn: '2026-12-06', total: 155_000_000n, claimSince: '2026-12-01' }),
  member('c', 'Ferretería Inventada', { type: 'COMPANY', active: false }),
];

const request = (rows: MemberDownloadRow[] = ROWS, filters: MemberFilters = {}, claims = true): MembersDownload => ({ table: 'MEMBERS', rows, filters, claims });

function sheetOf(rows?: MemberDownloadRow[], filters?: MemberFilters, claims?: boolean): TableSheet {
  const result = tableSheet(request(rows, filters, claims), 'EXCEL', CONTEXT);
  if (!result.ok) throw new Error(result.error);
  return result.sheet;
}

function printedOf(rows?: MemberDownloadRow[], filters?: MemberFilters, claims?: boolean): PrintedMembersSheet {
  const result = tableSheet(request(rows, filters, claims), 'PRINT', CONTEXT);
  if (!result.ok) throw new Error(result.error);
  return result.sheet;
}

const headers = (sheet: TableSheet) => sheet.columns.map((column) => column.header);
const column = (sheet: TableSheet, header: string) => sheet.rows.map((cells) => cells[headers(sheet).indexOf(header)]);

describe('el encabezado de la descarga de Miembros', () => {
  it('nombra la tabla, los filtros en palabras, quién la generó y cuántos miembros', () => {
    expect(sheetOf(ROWS, { search: 'ana', status: 'ACTIVE' }).heading).toEqual([
      'Casa de Oración Inventada · NIT 900.000.000-1 · Villa Ejemplo',
      'Miembros',
      'Filtros: Búsqueda «ana» · Activos',
      'Generada el 22 de diciembre de 2026 a las 9:40 a. m. por Lucía Inventada, tesorero · 3 miembros.',
    ]);
  });

  it('dice el estado en palabras, la búsqueda sola y «ninguno» sin filtros', () => {
    expect(sheetOf(ROWS, { status: 'INACTIVE' }).heading[2]).toBe('Filtros: Desactivados');
    expect(sheetOf(ROWS, { search: 'gómez' }).heading[2]).toBe('Filtros: Búsqueda «gómez»');
    expect(sheetOf(ROWS).heading[2]).toBe('Filtros: ninguno');
  });

  it('cuenta un solo miembro en singular', () => {
    expect(sheetOf([ROWS[0]]).heading[3]).toMatch(/· 1 miembro\.$/);
  });
});

describe('el nombre del archivo de Miembros', () => {
  it('es <Iglesia>-Miembros.xlsx, con o sin filtros', () => {
    expect(sheetOf().fileName).toBe('Casa-de-Oración-Inventada-Miembros.xlsx');
    expect(sheetOf(ROWS, { search: 'ana', status: 'ACTIVE' }).fileName).toBe('Casa-de-Oración-Inventada-Miembros.xlsx');
  });
});

describe('el Excel de Miembros', () => {
  it('trae Nombre, Tipo, Diezmos, Último diezmo, Total y Estado, más Reclamo en trámite', () => {
    const sheet = sheetOf();
    expect(headers(sheet)).toEqual(['Nombre', 'Tipo', 'Diezmos', 'Último diezmo', 'Total', 'Estado', 'Reclamo en trámite']);
    expect(sheet.columns.map((item) => item.kind)).toEqual(['text', 'text', 'text', 'day', 'pesos', 'text', 'text']);
    expect(sheet.name).toBe('Miembros');
  });

  it('deja las filas en el orden en que llegan, como en la pantalla', () => {
    expect(column(sheetOf([ROWS[2], ROWS[0], ROWS[1]]), 'Nombre')).toEqual(['Ferretería Inventada', 'Ana Inventada', 'Familia Rincón Inventada']);
  });

  it('escribe tipo y estado en palabras, la fecha como fecha y el total como número', () => {
    const sheet = sheetOf();
    expect(column(sheet, 'Tipo')).toEqual(['Persona', 'Familia', 'Empresa']);
    expect(column(sheet, 'Estado')).toEqual(['Activo', 'Activo', 'Desactivado']);
    expect(column(sheet, 'Diezmos')).toEqual([5, 6, 0]);
    expect(column(sheet, 'Último diezmo')).toEqual([new Date('2026-12-16T00:00:00Z'), new Date('2026-12-06T00:00:00Z'), null]);
    expect(column(sheet, 'Total')).toEqual([420_000, 1_550_000, 0]);
  });

  it('dice «Sí» en Reclamo en trámite solo a quien tiene un reclamo abierto', () => {
    expect(column(sheetOf(), 'Reclamo en trámite')).toEqual([null, 'Sí', null]);
  });

  it('sin el flag de reclamos no trae la columna ni la marca', () => {
    const sheet = sheetOf(ROWS, {}, false);
    expect(headers(sheet)).toEqual(['Nombre', 'Tipo', 'Diezmos', 'Último diezmo', 'Total', 'Estado']);
    expect(sheet.rows.every((cells) => cells.length === 6)).toBe(true);
  });

  it('cierra con una fila de totales: diezmos y Total', () => {
    const sheet = sheetOf();
    expect(sheet.totals).toEqual(['Totales · 3 miembros', null, 11, null, 1_970_000, null, null]);
    expect(sheet.net).toBeNull();
    expect(sheet.sums).toEqual({ tithes: 11, total: 197_000_000n });
    expect(sheet.count).toBe(3);
  });

  it('sin miembros arma la hoja con ceros', () => {
    const sheet = sheetOf([]);
    expect(sheet.rows).toEqual([]);
    expect(sheet.totals[0]).toBe('Totales · 0 miembros');
    expect(sheet.sums).toEqual({ tithes: 0, total: 0n });
  });
});

describe('la Hoja impresa de Miembros', () => {
  it('trae el encabezado, el aviso de datos personales y el título corto con los filtros', () => {
    const sheet = printedOf(ROWS, { status: 'ACTIVE' });
    expect(sheet.layout).toBe('MEMBERS');
    expect(sheet.church).toBe('Casa de Oración Inventada');
    expect(sheet.heading[1]).toBe('Miembros');
    expect(sheet.heading[2]).toBe('Filtros: Activos');
    expect(sheet.notice).toBe(PRINT_NOTICE);
    expect(sheet.short).toBe('Miembros · Activos');
    expect(printedOf().short).toBe('Miembros');
  });

  it('escribe las filas en el orden de la pantalla, con «—» donde la pantalla lo pone', () => {
    expect(printedOf().rows).toEqual([
      { name: 'Ana Inventada', type: 'Persona', tithes: '5', lastTithe: '16/12/2026', total: '$420.000', status: 'Activo', mark: null },
      { name: 'Familia Rincón Inventada', type: 'Familia', tithes: '6', lastTithe: '06/12/2026', total: '$1.550.000', status: 'Activo', mark: 'Reclamo en trámite' },
      { name: 'Ferretería Inventada', type: 'Empresa', tithes: '0', lastTithe: '—', total: '—', status: 'Desactivado', mark: null },
    ]);
  });

  it('sin el flag de reclamos no marca a nadie', () => {
    expect(printedOf(ROWS, {}, false).rows.map((row) => row.mark)).toEqual([null, null, null]);
  });

  it('cierra con la suma de los diezmos y del Total', () => {
    expect(printedOf().totals).toEqual({ label: 'Totales · 3 miembros', tithes: '11', total: '$1.970.000' });
  });
});

describe('el tope de Miembros', () => {
  const many = (count: number) => Array.from({ length: count }, (_, index) => member(`m${index}`, `Miembro ${index}`));

  it('con más de 5.000 miembros rechaza con el mismo mensaje del Libro, en el Excel y en la hoja', () => {
    const message = 'Son 5.001 miembros; acote las fechas o los filtros para descargar hasta 5.000.';
    expect(tableSheet(request(many(DOWNLOAD_LIMIT + 1)), 'EXCEL', CONTEXT)).toEqual({ ok: false, error: message });
    expect(tableSheet(request(many(DOWNLOAD_LIMIT + 1)), 'PRINT', CONTEXT)).toEqual({ ok: false, error: message });
  });

  it('arma la hoja con 5.000 miembros', () => {
    expect(sheetOf(many(DOWNLOAD_LIMIT)).count).toBe(DOWNLOAD_LIMIT);
    expect(printedOf(many(DOWNLOAD_LIMIT)).count).toBe(DOWNLOAD_LIMIT);
  });
});

describe('lo que queda en la Bitácora de Miembros', () => {
  it('son la tabla, la búsqueda y el estado', () => {
    expect(downloadSnapshot(request(ROWS, { search: 'ana', status: 'ACTIVE' }))).toEqual({ table: 'MEMBERS', search: 'ana', status: 'ACTIVE' });
  });

  it('sin filtros solo dice la tabla', () => {
    expect(downloadSnapshot(request())).toEqual({ table: 'MEMBERS' });
  });
});
