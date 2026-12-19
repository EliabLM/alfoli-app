import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { PrintedMember, PrintedMembersSheet } from '@/domain/table-download';
import { MembersPrintSheet } from './members-print-sheet';

afterEach(cleanup);

const line = (extra: Partial<PrintedMember>): PrintedMember => ({
  name: 'Ana Inventada',
  type: 'Persona',
  tithes: '5',
  lastTithe: '16/12/2026',
  total: '$420.000',
  status: 'Activo',
  mark: null,
  ...extra,
});

const SHEET: PrintedMembersSheet = {
  layout: 'MEMBERS',
  name: 'Miembros',
  church: 'Casa de Oración Inventada',
  short: 'Miembros · Activos',
  heading: [
    'Casa de Oración Inventada · NIT 900.000.000-1 · Villa Ejemplo',
    'Miembros',
    'Filtros: Activos',
    'Generada el 22 de diciembre de 2026 a las 9:40 a. m. por Lucía Inventada, tesorero · 3 miembros.',
  ],
  note: null,
  notice: 'Documento interno de la iglesia: contiene datos personales',
  rows: [
    line({}),
    line({ name: 'Familia Rincón Inventada', type: 'Familia', tithes: '6', lastTithe: '06/12/2026', total: '$1.550.000', mark: 'Reclamo en trámite' }),
    line({ name: 'Ferretería Inventada', type: 'Empresa', tithes: '0', lastTithe: '—', total: '—', status: 'Desactivado' }),
  ],
  totals: { label: 'Totales · 3 miembros', tithes: '11', total: '$1.970.000' },
  count: 3,
};

const show = (sheet: PrintedMembersSheet = SHEET) => render(<MembersPrintSheet sheet={sheet} />);
const article = () => screen.getByRole('article', { name: 'Hoja impresa', hidden: true });
const bodyRows = () => within(article()).getAllByRole('row', { hidden: true }).slice(1);
const cells = (row: HTMLElement) => within(row).getAllByRole('cell', { hidden: true }).map((cell) => cell.textContent);

describe('la Hoja impresa de Miembros', () => {
  it('abre con la iglesia, la tabla, los filtros en palabras, quién la generó y el recuadro de datos personales', () => {
    show();

    const header = within(article()).getByRole('banner', { hidden: true });
    expect(header.textContent).toContain('Casa de Oración Inventada · NIT 900.000.000-1 · Villa Ejemplo');
    expect(within(header).getByRole('heading', { name: 'Miembros', hidden: true })).toBeTruthy();
    expect(header.textContent).toContain('Filtros: Activos');
    expect(header.textContent).toContain('por Lucía Inventada, tesorero · 3 miembros.');
    expect(within(header).getByText('Documento interno de la iglesia: contiene datos personales').className).toContain('border');
  });

  it('está oculta en pantalla y visible al imprimir, sin firmas', () => {
    show();

    expect(article().className).toContain('hidden');
    expect(article().className).toContain('print:block');
    expect(article().hasAttribute('data-print-sheet')).toBe(true);
    expect(article().textContent).not.toMatch(/firma/i);
  });

  it('lleva las columnas de la pantalla, sin Acciones', () => {
    show();

    expect(within(article()).getAllByRole('columnheader', { hidden: true }).map((cell) => cell.textContent)).toEqual([
      'Nombre',
      'Tipo',
      'Diezmos',
      'Último diezmo',
      'Total',
      'Estado',
    ]);
    expect(cells(bodyRows()[0])).toEqual(['Ana Inventada', 'Persona', '5', '16/12/2026', '$420.000', 'Activo']);
    expect(cells(bodyRows()[2])).toEqual(['Ferretería Inventada', 'Empresa', '0', '—', '—', 'Desactivado']);
  });

  it('pone el nombre en negrilla y el reclamo en trámite entre paréntesis y en cursiva', () => {
    show();

    const [plain, claimed] = bodyRows();
    expect(within(plain).getByText('Ana Inventada').tagName).toBe('B');
    expect(within(plain).queryByText('(Reclamo en trámite)')).toBeNull();
    expect(within(claimed).getByText('Familia Rincón Inventada').tagName).toBe('B');
    expect(within(claimed).getByText('(Reclamo en trámite)').tagName).toBe('I');
  });

  it('repite los títulos de las columnas desde la página 2 con el thead y pone «… · sigue» en el margen', () => {
    const { container } = show();

    expect(container.querySelector('thead')).not.toBeNull();
    const rules = container.querySelector('style')!.textContent!;
    expect(rules).toContain('Miembros · Activos · sigue');
    expect(rules).toContain('Casa de Oración Inventada · Miembros · Activos');
    expect(rules).toContain('Página');
  });

  it('termina con una fila de totales en negrilla: la suma de los diezmos y del Total', () => {
    show();

    const totals = bodyRows().at(-1)!;
    expect(totals.className).toContain('font-bold');
    expect(totals.textContent).toBe('Totales · 3 miembros11$1.970.000');
  });
});
