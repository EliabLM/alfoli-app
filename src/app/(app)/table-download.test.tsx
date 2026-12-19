import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveFile } from './download-file';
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
