import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderEnvelopeLegend, type LegendFields } from '@/domain/envelope-legend';
import { saveFile } from '../download-file';
import { LegendView } from './legend-view';

vi.mock('../download-file', () => ({ saveFile: vi.fn() }));

const church = {
  name: 'Iglesia Monte de Prueba',
  nit: '900.000.000-1',
  city: 'Ciudad de Prueba',
  address: 'Calle 1 # 2-3',
  phone: '300 000 0000',
  email: 'iglesia@ejemplo.test',
  representative: 'Pastor Ejemplo',
  contact: 'consultas@ejemplo.test',
};

const POLICY = 'https://alfoli.example/p/k7m2x9qa3b';

function setup(overrides: Partial<LegendFields['church']> = {}, policyUrl: string | null = POLICY, detailsHref: string | null = '/iglesia') {
  const fields = { church: { ...church, ...overrides }, policyUrl };
  render(
    <LegendView
      legends={{ ENVELOPE: renderEnvelopeLegend('ENVELOPE', fields), STAMP: renderEnvelopeLegend('STAMP', fields) }}
      policyUrl={policyUrl}
      detailsHref={detailsHref}
    />,
  );
}

const fetchMock = vi.fn<typeof fetch>();
const print = vi.fn();
const writeText = vi.fn<(text: string) => Promise<void>>();

const FILE = new Response('Iglesia Monte de Prueba, ...', {
  headers: { 'content-disposition': `attachment; filename="leyenda-sobre-Iglesia.txt"; filename*=UTF-8''leyenda-sobre-Iglesia-Monte-de-Prueba.txt` },
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('print', print);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  writeText.mockResolvedValue();
  fetchMock.mockImplementation(async () => FILE.clone());
});

afterEach(cleanup);

const lines = () => within(screen.getByRole('list', { name: 'Líneas de la leyenda' })).getAllByRole('listitem');

describe('the legend of the envelope', () => {
  it('opens on the envelope, with its six numbered lines and the box to sign', () => {
    setup();

    expect(screen.getByRole('heading', { level: 1, name: 'Leyenda del sobre' })).toBeTruthy();
    expect(lines()).toHaveLength(6);
    expect(lines()[0].textContent).toContain('Iglesia Monte de Prueba, NIT 900.000.000-1, Ciudad de Prueba, usará su nombre');
    expect(lines()[4].textContent).toContain('Consultas: consultas@ejemplo.test, tel. 300 000 0000. Política completa: alfoli.example/p/k7m2x9qa3b.');
    expect(screen.getByText('[ ] Autorizo', { exact: false })).toBeTruthy();
  });

  it('changes to the stamp, with three lines and its own box', () => {
    setup();

    fireEvent.click(screen.getByRole('radio', { name: 'Sello · 4 líneas' }));

    expect(lines()).toHaveLength(3);
    expect(lines()[2].textContent).toContain('Política: alfoli.example/p/k7m2x9qa3b. Menores de 18: no marquen.');
    expect((screen.getByRole('radio', { name: 'Sello · 4 líneas' }) as HTMLInputElement).checked).toBe(true);
  });

  it('says nothing about the contact when it is there', () => {
    setup();
    expect(screen.queryByText(/Falta el contacto/)).toBeNull();
  });

  it('warns, without blocking, when the contact is missing, and points to where to fill it in', () => {
    setup({ contact: null });

    expect(screen.getByText('Falta el contacto para consultas: la línea 5 queda incompleta.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Completarlo' }).getAttribute('href')).toBe('/iglesia');
    expect((screen.getByRole('button', { name: 'Descargar texto' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('radio', { name: 'Sello · 4 líneas' }));
    expect(screen.getByText('Falta el contacto para consultas: la línea 3 queda incompleta.')).toBeTruthy();
  });

  it('gives no link to fill it in when the screen of the church data is not on', () => {
    setup({ contact: null }, POLICY, null);
    expect(screen.queryByRole('link', { name: 'Completarlo' })).toBeNull();
  });
});

describe('downloading the text', () => {
  it('asks the server, which writes it in the log, and saves the file with the name it gives', async () => {
    setup();

    fireEvent.click(screen.getByRole('button', { name: 'Descargar texto' }));

    await screen.findByText('Se descargó leyenda-sobre-Iglesia-Monte-de-Prueba.txt.');
    expect(fetchMock).toHaveBeenCalledWith(
      '/leyenda/descargar',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ kind: 'ENVELOPE', format: 'TEXT' }) }),
    );
    expect(saveFile).toHaveBeenCalledWith(expect.anything(), 'leyenda-sobre-Iglesia-Monte-de-Prueba.txt');
  });

  it('asks for the stamp when it is the one on screen', async () => {
    setup();
    fireEvent.click(screen.getByRole('radio', { name: 'Sello · 4 líneas' }));

    fireEvent.click(screen.getByRole('button', { name: 'Descargar texto' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][1]?.body).toBe(JSON.stringify({ kind: 'STAMP', format: 'TEXT' }));
  });

  it('says it could not and saves nothing when the server fails', async () => {
    fetchMock.mockImplementationOnce(async () => Response.json({ error: 'Solo el tesorero puede descargar la leyenda del sobre.' }, { status: 403 }));
    setup();

    fireEvent.click(screen.getByRole('button', { name: 'Descargar texto' }));

    expect((await screen.findByRole('alert')).textContent).toBe('Solo el tesorero puede descargar la leyenda del sobre.');
    expect(saveFile).not.toHaveBeenCalled();
  });

  it('says the same, in general words, when the connection fails', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    setup();

    fireEvent.click(screen.getByRole('button', { name: 'Descargar texto' }));

    expect((await screen.findByRole('alert')).textContent).toBe('No pudimos preparar la leyenda. Intente de nuevo.');
  });
});

describe('printing', () => {
  it('writes it in the log first and then opens the print dialog', async () => {
    fetchMock.mockImplementation(async () => new Response(null, { status: 204 }));
    setup();

    fireEvent.click(screen.getByRole('button', { name: 'Imprimir' }));

    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      '/leyenda/descargar',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ kind: 'ENVELOPE', format: 'PRINT' }) }),
    );
  });

  it('does not print what it could not write in the log', async () => {
    fetchMock.mockImplementationOnce(async () => new Response(null, { status: 500 }));
    setup();

    fireEvent.click(screen.getByRole('button', { name: 'Imprimir' }));

    expect((await screen.findByRole('alert')).textContent).toBe('No pudimos preparar la leyenda. Intente de nuevo.');
    expect(print).not.toHaveBeenCalled();
  });
});

describe('the public address of the policy', () => {
  it('shows it without the scheme, says where it goes and copies the whole address', async () => {
    setup();
    const card = within(screen.getByRole('region', { name: 'Dirección pública de su política' }));

    expect(card.getByText('alfoli.example/p/k7m2x9qa3b')).toBeTruthy();
    expect(card.getByText('Va en la línea 5. Cualquiera la abre sin entrar a Alfolí.')).toBeTruthy();
    fireEvent.click(card.getByRole('button', { name: 'Copiar' }));

    await screen.findByText('Se copió la dirección.');
    expect(writeText).toHaveBeenCalledWith(POLICY);
  });

  it('says it is not available yet, with nothing to copy, while the public pages are off', () => {
    setup({}, null);
    const card = within(screen.getByRole('region', { name: 'Dirección pública de su política' }));

    expect(card.getByText(/todavía no está disponible/i)).toBeTruthy();
    expect(card.queryByRole('button', { name: 'Copiar' })).toBeNull();
  });
});
