import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveFile } from './download-file';
import { ExcelExportCard } from './excel-export-card';

vi.mock('./download-file', () => ({ saveFile: vi.fn() }));

const FILE = 'Casa-de-Oración-Inventada-2026-12-18.xlsx';
const DISPOSITION = `attachment; filename="Casa-de-Oracion-Inventada-2026-12-18.xlsx"; filename*=UTF-8''Casa-de-Oraci%C3%B3n-Inventada-2026-12-18.xlsx`;

const file = () => new Response('PK-archivo', { status: 200, headers: { 'content-disposition': DISPOSITION } });

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockImplementation(async () => file());
});

afterEach(cleanup);

const card = () => within(screen.getByRole('region', { name: 'Copia de todo en Excel' }));

describe('la tarjeta de la copia en Excel', () => {
  it('dice qué trae el archivo y cómo se llama', () => {
    render(<ExcelExportCard fileName={FILE} />);

    expect(screen.getByRole('heading', { name: 'Copia de todo en Excel', level: 2 })).toBeTruthy();
    expect(
      card().getByText(
        `Un archivo con una hoja por tema: Libro, Miembros, Fondos, Ministerios, Rubros, Cuentas, Conciliaciones, Salidas y Bitácora. Se llama ${FILE}.`,
      ),
    ).toBeTruthy();
    expect(card().getByRole('button', { name: 'Descargar Excel' })).toBeTruthy();
  });

  it('pide el archivo, lo guarda con el nombre que manda el servidor y avisa que se descargó', async () => {
    render(<ExcelExportCard fileName="Otro-nombre.xlsx" />);

    fireEvent.click(card().getByRole('button', { name: 'Descargar Excel' }));

    await screen.findByText(`Se descargó ${FILE}.`);
    expect(fetchMock).toHaveBeenCalledWith('/exportar', expect.objectContaining({ method: 'POST' }));
    expect(saveFile).toHaveBeenCalledWith(expect.objectContaining({ size: 'PK-archivo'.length }), FILE);
    expect(card().getByRole('button', { name: 'Descargar Excel' })).toBeTruthy();
  });

  it('mientras prepara el archivo, el botón dice «Preparando el archivo…», no se puede repetir y se pide una sola vez', async () => {
    let finish: (answer: Response) => void = () => {};
    fetchMock.mockImplementation(() => new Promise<Response>((resolve) => (finish = resolve)));
    render(<ExcelExportCard fileName={FILE} />);

    fireEvent.click(card().getByRole('button', { name: 'Descargar Excel' }));

    const preparing = await card().findByRole('button', { name: 'Preparando el archivo…' });
    expect((preparing as HTMLButtonElement).disabled).toBe(true);
    expect(preparing.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(preparing);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    finish(file());
    await screen.findByText(`Se descargó ${FILE}.`);
  });

  it('si no se pudo preparar, lo dice y deja intentar de nuevo', async () => {
    fetchMock.mockImplementationOnce(async () => Response.json({ error: 'No pudimos preparar el archivo. Intente de nuevo.' }, { status: 500 }));
    render(<ExcelExportCard fileName={FILE} />);

    fireEvent.click(card().getByRole('button', { name: 'Descargar Excel' }));

    expect((await card().findByRole('alert')).textContent).toBe('No pudimos preparar el archivo. Intente de nuevo.');
    expect(saveFile).not.toHaveBeenCalled();
    fireEvent.click(card().getByRole('button', { name: 'Intentar de nuevo' }));
    await screen.findByText(`Se descargó ${FILE}.`);
    expect(card().queryByRole('alert')).toBeNull();
  });

  it('si la conexión falla, dice lo mismo', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    render(<ExcelExportCard fileName={FILE} />);

    fireEvent.click(card().getByRole('button', { name: 'Descargar Excel' }));

    expect((await card().findByRole('alert')).textContent).toBe('No pudimos preparar el archivo. Intente de nuevo.');
  });

  it('si el servidor explica el rechazo, muestra su mensaje', async () => {
    fetchMock.mockImplementationOnce(async () => Response.json({ error: 'Esta iglesia ya no usa Alfolí.' }, { status: 403 }));
    render(<ExcelExportCard fileName={FILE} />);

    fireEvent.click(card().getByRole('button', { name: 'Descargar Excel' }));

    await waitFor(() => expect(card().getByRole('alert').textContent).toBe('Esta iglesia ya no usa Alfolí.'));
  });

  it('si el servidor responde sin explicar, usa el mensaje de siempre', async () => {
    fetchMock.mockImplementationOnce(async () => new Response(null, { status: 401 }));
    render(<ExcelExportCard fileName={FILE} />);

    fireEvent.click(card().getByRole('button', { name: 'Descargar Excel' }));

    await waitFor(() => expect(card().getByRole('alert').textContent).toBe('No pudimos preparar el archivo. Intente de nuevo.'));
  });

  it('corta la espera a los dos minutos', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    render(<ExcelExportCard fileName={FILE} />);

    fireEvent.click(card().getByRole('button', { name: 'Descargar Excel' }));

    await screen.findByText(`Se descargó ${FILE}.`);
    expect(timeout).toHaveBeenCalledWith(120_000);
  });
});
