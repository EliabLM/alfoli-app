import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrintedSheet } from '@/domain/table-download';
import { saveFile } from './download-file';
import type { PrintOutcome } from './print-outcome';
import { TableDownload } from './table-download';

vi.mock('./download-file', () => ({ saveFile: vi.fn() }));

const FILE = 'Casa-de-Oración-Inventada-Libro-2026-11-01-a-2026-11-30.xlsx';
const DISPOSITION = `attachment; filename="x.xlsx"; filename*=UTF-8''${encodeURIComponent(FILE)}`;
const HREF = '/libro/descargar?desde=2026-11-01&hasta=2026-11-30';
const TOO_MANY = 'Son 6.214 movimientos; acote las fechas o los filtros para descargar hasta 5.000.';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockImplementation(async () => new Response('PK-libro', { status: 200, headers: { 'content-disposition': DISPOSITION } }));
});

afterEach(cleanup);

const group = () => within(screen.getByRole('group', { name: 'Sacar lo filtrado' }));
const show = (disabled = false) => render(<TableDownload href={HREF} fileName="Casa-Libro.xlsx" disabled={disabled} />);

describe('el botón que descarga lo filtrado en Excel', () => {
  it('pide lo filtrado, lo guarda con el nombre que manda el servidor y avisa que se descargó', async () => {
    show();

    fireEvent.click(group().getByRole('button', { name: 'Descargar Excel' }));

    await screen.findByText(`Se descargó ${FILE}.`);
    expect(fetchMock).toHaveBeenCalledWith(HREF, expect.objectContaining({ method: 'POST' }));
    expect(saveFile).toHaveBeenCalledWith(expect.objectContaining({ size: 'PK-libro'.length }), FILE);
  });

  it('mientras prepara dice «Preparando…», no se puede tocar y se pide una sola vez', async () => {
    let finish: (answer: Response) => void = () => {};
    fetchMock.mockImplementation(() => new Promise<Response>((resolve) => (finish = resolve)));
    show();

    fireEvent.click(group().getByRole('button', { name: 'Descargar Excel' }));

    const preparing = await group().findByRole('button', { name: 'Preparando…' });
    expect((preparing as HTMLButtonElement).disabled).toBe(true);
    expect(preparing.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(preparing);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    finish(new Response('PK', { status: 200 }));
    await screen.findByText('Se descargó Casa-Libro.xlsx.');
  });

  it('si no se pudo preparar, lo dice en una línea y deja intentar de nuevo', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
    show();

    fireEvent.click(group().getByRole('button', { name: 'Descargar Excel' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('No pudimos preparar el archivo. Intente de nuevo.');
    fireEvent.click(within(alert).getByRole('button', { name: 'Intentar de nuevo' }));
    await screen.findByRole('status');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('con más de 5.000 dice cuántos son y no baja nada', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ error: TOO_MANY }, { status: 422 }));
    show();

    fireEvent.click(group().getByRole('button', { name: 'Descargar Excel' }));

    expect((await screen.findByRole('alert')).textContent).toBe(TOO_MANY);
    expect(saveFile).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Intentar de nuevo' })).toBeNull();
  });

  it('sin resultados el botón está apagado', () => {
    show(true);

    expect((group().getByRole('button', { name: 'Descargar Excel' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

const SHEET: PrintedSheet = {
  layout: 'LEDGER',
  name: 'Libro',
  church: 'Casa de Oración Inventada',
  short: 'Libro',
  heading: ['Casa de Oración Inventada', 'Libro', 'Filtros: ninguno', 'Generada el 22 de diciembre de 2026 a las 9:40 a. m. por Lucía Inventada, tesorero · 1 movimiento, de la más vieja a la más reciente.'],
  note: null,
  notice: 'Documento interno de la iglesia: contiene datos personales',
  balance: false,
  rows: [{ date: '05/11/2026', title: 'Ofrenda del culto', detail: null, mark: null, account: 'Efectivo', status: 'Pendiente', income: '$900.000', expense: null, balance: null }],
  totals: { label: 'Totales · 1 movimiento', income: '$900.000', expense: '$0', net: '$900.000' },
  count: 1,
};

const printMock = vi.fn<() => Promise<PrintOutcome>>();
const windowPrint = vi.fn();

beforeEach(() => {
  printMock.mockResolvedValue({ state: 'ready', sheet: SHEET });
  vi.stubGlobal('print', windowPrint);
});

const showWithPrint = (disabled = false) => render(<TableDownload href={HREF} fileName="Casa-Libro.xlsx" disabled={disabled} print={printMock} />);
const sheetOnPage = () => screen.queryByRole('article', { name: 'Hoja impresa', hidden: true });

describe('el botón que imprime lo filtrado', () => {
  it('trae lo filtrado, muestra la Hoja impresa y abre la impresión del navegador sin bajar ningún archivo', async () => {
    showWithPrint();

    fireEvent.click(group().getByRole('button', { name: 'Imprimir' }));

    await waitFor(() => expect(windowPrint).toHaveBeenCalledTimes(1));
    expect(printMock).toHaveBeenCalledTimes(1);
    expect(sheetOnPage()).not.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(saveFile).not.toHaveBeenCalled();
  });

  it('al terminar de imprimir quita la hoja, para que imprimir la pantalla siga siendo la pantalla', async () => {
    showWithPrint();
    fireEvent.click(group().getByRole('button', { name: 'Imprimir' }));
    await waitFor(() => expect(sheetOnPage()).not.toBeNull());

    window.dispatchEvent(new Event('afterprint'));

    await waitFor(() => expect(sheetOnPage()).toBeNull());
  });

  it('va junto a «Descargar Excel» en el mismo grupo', () => {
    showWithPrint();

    expect(group().getAllByRole('button').map((button) => button.textContent)).toEqual(['Descargar Excel', 'Imprimir']);
  });

  it('sin el modo de imprimir, solo está el botón de Excel', () => {
    show();

    expect(screen.queryByRole('button', { name: 'Imprimir' })).toBeNull();
  });

  it('mientras prepara, solo el botón tocado dice «Preparando…» y el otro sigue como estaba', async () => {
    let finish: (outcome: PrintOutcome) => void = () => {};
    printMock.mockImplementation(() => new Promise<PrintOutcome>((resolve) => (finish = resolve)));
    showWithPrint();

    fireEvent.click(group().getByRole('button', { name: 'Imprimir' }));

    const preparing = await group().findByRole('button', { name: 'Preparando…' });
    expect((preparing as HTMLButtonElement).disabled).toBe(true);
    expect(group().getAllByRole('button').map((button) => button.textContent)).toEqual(['Descargar Excel', 'Preparando…']);
    expect((group().getByRole('button', { name: 'Descargar Excel' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(preparing);
    expect(printMock).toHaveBeenCalledTimes(1);
    finish({ state: 'ready', sheet: SHEET });
    await waitFor(() => expect(windowPrint).toHaveBeenCalled());
    expect(group().getByRole('button', { name: 'Imprimir' })).toBeTruthy();
  });

  it('si no se pudo preparar, lo dice en una línea y «Intentar de nuevo» vuelve a pedir la hoja', async () => {
    printMock.mockResolvedValueOnce({ state: 'error', message: 'No pudimos preparar el archivo. Intente de nuevo.' });
    showWithPrint();

    fireEvent.click(group().getByRole('button', { name: 'Imprimir' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('No pudimos preparar el archivo. Intente de nuevo.');
    expect(windowPrint).not.toHaveBeenCalled();
    fireEvent.click(within(alert).getByRole('button', { name: 'Intentar de nuevo' }));
    await waitFor(() => expect(windowPrint).toHaveBeenCalledTimes(1));
    expect(printMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('si la petición se cae, también lo dice y deja intentar de nuevo', async () => {
    printMock.mockRejectedValueOnce(new Error('network'));
    showWithPrint();

    fireEvent.click(group().getByRole('button', { name: 'Imprimir' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('No pudimos preparar el archivo. Intente de nuevo.');
    expect(within(alert).getByRole('button', { name: 'Intentar de nuevo' })).toBeTruthy();
  });

  it('con más de 5.000 dice cuántos son, no muestra la hoja y no abre la impresión', async () => {
    printMock.mockResolvedValueOnce({ state: 'limit', message: TOO_MANY });
    showWithPrint();

    fireEvent.click(group().getByRole('button', { name: 'Imprimir' }));

    expect((await screen.findByRole('alert')).textContent).toBe(TOO_MANY);
    expect(sheetOnPage()).toBeNull();
    expect(windowPrint).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Intentar de nuevo' })).toBeNull();
  });

  it('el error de Excel se reintenta con Excel y el de imprimir con imprimir', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
    showWithPrint();
    fireEvent.click(group().getByRole('button', { name: 'Descargar Excel' }));
    fireEvent.click(await within(await screen.findByRole('alert')).findByRole('button', { name: 'Intentar de nuevo' }));

    await screen.findByText(`Se descargó ${FILE}.`);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(printMock).not.toHaveBeenCalled();
  });

  it('sin resultados los dos botones están apagados', () => {
    showWithPrint(true);

    expect(group().getAllByRole('button').map((button) => (button as HTMLButtonElement).disabled)).toEqual([true, true]);
  });
});
