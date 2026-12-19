import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FundLedgerRow } from '@/domain/fund-ledger';
import type { PrintedSheet } from '@/domain/table-download';
import type { PrintOutcome } from '../../print-outcome';
import { fundFiltersToQuery, readFundFilters } from '@/domain/fund-ledger-filters';
import { fundBook } from './fund-book.fixtures';
import { FundLedgerView } from './fund-ledger-view';

const address = vi.hoisted(() => ({ query: '' }));

vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/fondos/f-dd',
  useSearchParams: () => new URLSearchParams(address.query),
}));
vi.mock('../../download-file', () => ({ saveFile: vi.fn() }));

const FILE = 'Casa-de-Oración-Inventada-Diezmo-de-diezmos.xlsx';
const DISPOSITION = `attachment; filename="x.xlsx"; filename*=UTF-8''${encodeURIComponent(FILE)}`;
const base = { reconciled: false, reversed: false, reversible: false, reversal: null };
const ROWS: FundLedgerRow[] = [
  { ...base, id: 'o-1', source: 'OUTFLOW', type: 'OUTFLOW', date: '2026-12-06', concept: 'Líder de alabanza', amount: 1_500_000n, in: null, out: 1_500_000n, balance: 1_400_000n },
  { ...base, id: 'e-1', source: 'ENTRY', type: 'FUND_TRANSFER', date: '2026-11-19', concept: 'Reparto', amount: 2_900_000n, in: 2_900_000n, out: null, balance: 2_900_000n, reconciled: true },
];
const SHEET = { name: 'Libro del fondo', count: 2 } as PrintedSheet;

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.clearAllMocks();
  address.query = '';
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockImplementation(async () => new Response('PK-fondo', { status: 200, headers: { 'content-disposition': DISPOSITION } }));
  window.print = vi.fn();
});

afterEach(cleanup);

type Props = { downloadable?: boolean; print?: (query: string) => Promise<PrintOutcome>; rows?: FundLedgerRow[]; total?: number };

function show({ downloadable, print, rows = ROWS, total = rows.length }: Props = {}) {
  const book = fundBook(rows, { total, movementCount: ROWS.length, query: fundFiltersToQuery(readFundFilters(new URLSearchParams(address.query))) });
  return render(
    <FundLedgerView
      fund={{ id: 'f-dd', name: 'Diezmo de diezmos', active: true }}
      initial={book}
      load={async () => book}
      canWrite
      today="2026-12-11"
      actions={{ record: async () => ({ error: null, done: 0 }), edit: async () => ({ error: null, done: 0 }), remove: async () => ({ error: null, done: 0 }) }}
      downloadable={downloadable}
      print={print}
    />,
  );
}

const buttons = () => screen.queryAllByRole('group', { name: 'Sacar lo filtrado' });

describe('los botones de descargar e imprimir en el Libro del fondo', () => {
  it('con el flag apagado no hay botones', () => {
    show({ downloadable: false });

    expect(buttons()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Descargar Excel' })).toBeNull();
  });

  it('con el flag encendido van en el grupo «Sacar lo filtrado», Descargar Excel e Imprimir', () => {
    show({ downloadable: true, print: async () => ({ state: 'ready', sheet: SHEET }) });

    expect(buttons().length).toBeGreaterThan(0);
    for (const group of buttons()) {
      expect(within(group).getAllByRole('button').map((button) => button.textContent)).toEqual(['Descargar Excel', 'Imprimir']);
    }
  });

  it('Descargar Excel pide el archivo del fondo con los filtros de la dirección', async () => {
    address.query = 'sentido=sale&desde=2026-11-01&hasta=2026-11-30';
    show({ downloadable: true, print: async () => ({ state: 'ready', sheet: SHEET }) });

    fireEvent.click(within(buttons()[0]).getByRole('button', { name: 'Descargar Excel' }));

    await screen.findByText(`Se descargó ${FILE}.`);
    expect(fetchMock).toHaveBeenCalledWith('/fondos/f-dd/descargar?desde=2026-11-01&hasta=2026-11-30&sentido=sale', expect.objectContaining({ method: 'POST' }));
  });

  it('sin filtros pide la dirección sin parámetros', async () => {
    show({ downloadable: true });

    fireEvent.click(within(buttons()[0]).getByRole('button', { name: 'Descargar Excel' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/fondos/f-dd/descargar', expect.objectContaining({ method: 'POST' })));
  });

  it('Imprimir pide la hoja con los mismos filtros y abre la impresión con el título del fondo', async () => {
    address.query = 'sentido=entra';
    const print = vi.fn(async (): Promise<PrintOutcome> => ({
      state: 'ready',
      sheet: { ...SHEET, layout: 'FUND_LEDGER', church: 'Casa', short: 'Libro del fondo Diezmo de diezmos · Entra', heading: ['Casa', 'Libro del fondo Diezmo de diezmos', 'Filtros: Entra', 'Generada'], note: null, notice: 'x', balance: false, rows: [], totals: { label: 'Totales', income: '$0', expense: '$0', net: '$0' } },
    }));
    show({ downloadable: true, print });

    fireEvent.click(within(buttons()[0]).getByRole('button', { name: 'Imprimir' }));

    await waitFor(() => expect(window.print).toHaveBeenCalled());
    expect(print).toHaveBeenCalledWith('sentido=entra');
    expect(screen.getByRole('heading', { name: 'Libro del fondo Diezmo de diezmos', hidden: true })).toBeTruthy();
  });

  it('con más de 5.000 muestra el mensaje del tope', async () => {
    const message = 'Son 6.214 movimientos; acote las fechas o los filtros para descargar hasta 5.000.';
    show({ downloadable: true, print: async () => ({ state: 'limit', message }) });

    fireEvent.click(within(buttons()[0]).getByRole('button', { name: 'Imprimir' }));

    expect((await screen.findByRole('alert')).textContent).toContain(message);
  });

  it('sin resultados los dos botones están apagados', () => {
    address.query = 'sentido=sale&desde=2026-12-10';
    show({ downloadable: true, print: async () => ({ state: 'ready', sheet: SHEET }), rows: [], total: 0 });

    const group = within(buttons()[0]);
    expect((group.getByRole('button', { name: 'Descargar Excel' }) as HTMLButtonElement).disabled).toBe(true);
    expect((group.getByRole('button', { name: 'Imprimir' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
