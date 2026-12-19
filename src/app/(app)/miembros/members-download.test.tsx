import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrintedMembersSheet } from '@/domain/table-download';
import type { PrintOutcome } from '../print-outcome';
import { MembersView } from './members-view';
import { bookOf, summary } from './test-book';

const address = vi.hoisted(() => ({ query: '' }));

vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/miembros',
  useSearchParams: () => new URLSearchParams(address.query),
}));
vi.mock('../download-file', () => ({ saveFile: vi.fn() }));

const FILE = 'Casa-de-Oración-Inventada-Miembros.xlsx';
const DISPOSITION = `attachment; filename="x.xlsx"; filename*=UTF-8''${encodeURIComponent(FILE)}`;
const SHEET = { name: 'Miembros', count: 1 } as PrintedMembersSheet;
const actions = { create: vi.fn(), update: vi.fn(), change: vi.fn(), load: async () => [], page: vi.fn() };

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.clearAllMocks();
  address.query = '';
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockImplementation(async () => new Response('PK-miembros', { status: 200, headers: { 'content-disposition': DISPOSITION } }));
  window.print = vi.fn();
  vi.spyOn(window.history, 'replaceState').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

type Props = { downloadable?: boolean; print?: (query: string) => Promise<PrintOutcome>; rows?: ReturnType<typeof summary>[]; total?: number };

function show({ downloadable, print, rows = [summary('Ana Inventada', { id: 'm-1' })], total = rows.length }: Props = {}) {
  return render(
    <MembersView
      churchName="Iglesia de Prueba"
      initial={bookOf(rows, { total, memberCount: Math.max(total, 1), query: address.query })}
      canWrite
      actions={actions}
      downloadable={downloadable}
      print={print}
    />,
  );
}

const buttons = () => screen.queryAllByRole('group', { name: 'Sacar lo filtrado' });

describe('los botones de descargar e imprimir en Miembros', () => {
  it('con el flag apagado no hay botones', () => {
    show({ downloadable: false });

    expect(buttons()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Descargar Excel' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Imprimir' })).toBeNull();
  });

  it('con el flag encendido van en el grupo «Sacar lo filtrado», Descargar Excel e Imprimir', () => {
    show({ downloadable: true, print: async () => ({ state: 'ready', sheet: SHEET }) });

    expect(buttons().length).toBeGreaterThan(0);
    for (const group of buttons()) {
      expect(within(group).getAllByRole('button').map((button) => button.textContent)).toEqual(['Descargar Excel', 'Imprimir']);
    }
  });

  it('Descargar Excel pide el archivo con el texto y el estado de la dirección', async () => {
    address.query = 'buscar=ana&estado=activos';
    show({ downloadable: true, print: async () => ({ state: 'ready', sheet: SHEET }) });

    fireEvent.click(within(buttons()[0]).getByRole('button', { name: 'Descargar Excel' }));

    await screen.findByText(`Se descargó ${FILE}.`);
    expect(fetchMock).toHaveBeenCalledWith('/miembros/descargar?buscar=ana&estado=activos', expect.objectContaining({ method: 'POST' }));
  });

  it('sin filtros pide la dirección sin parámetros', async () => {
    show({ downloadable: true });

    fireEvent.click(within(buttons()[0]).getByRole('button', { name: 'Descargar Excel' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/miembros/descargar', expect.objectContaining({ method: 'POST' })));
  });

  it('Imprimir pide la hoja con los mismos filtros y abre la impresión', async () => {
    address.query = 'estado=desactivados';
    const print = vi.fn(async (): Promise<PrintOutcome> => ({
      state: 'ready',
      sheet: { ...SHEET, layout: 'MEMBERS', church: 'Casa', short: 'Miembros · Desactivados', heading: ['Casa', 'Miembros', 'Filtros: Desactivados', 'Generada'], note: null, notice: 'x', rows: [], totals: { label: 'Totales', tithes: '0', total: '$0' } },
    }));
    show({ downloadable: true, print });

    fireEvent.click(within(buttons()[0]).getByRole('button', { name: 'Imprimir' }));

    await waitFor(() => expect(window.print).toHaveBeenCalled());
    expect(print).toHaveBeenCalledWith('estado=desactivados');
    expect(screen.getByRole('article', { name: 'Hoja impresa', hidden: true })).toBeTruthy();
  });

  it('con más de 5.000 muestra el mensaje del tope', async () => {
    const message = 'Son 6.214 miembros; acote las fechas o los filtros para descargar hasta 5.000.';
    show({ downloadable: true, print: async () => ({ state: 'limit', message }) });

    fireEvent.click(within(buttons()[0]).getByRole('button', { name: 'Imprimir' }));

    expect((await screen.findByRole('alert')).textContent).toContain(message);
  });

  it('sin resultados los dos botones están apagados', () => {
    address.query = 'buscar=nadie';
    show({ downloadable: true, print: async () => ({ state: 'ready', sheet: SHEET }), rows: [], total: 0 });

    const group = within(buttons()[0]);
    expect((group.getByRole('button', { name: 'Descargar Excel' }) as HTMLButtonElement).disabled).toBe(true);
    expect((group.getByRole('button', { name: 'Imprimir' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
