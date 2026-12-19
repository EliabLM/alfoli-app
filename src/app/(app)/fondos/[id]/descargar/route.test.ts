import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotFoundError, TooManyRowsError } from '@/server/download';
import { NotAllowedError } from '@/server/treasury/context';
import { POST } from './route';

const { appAccess, enabledFor, downloadFundLedger } = vi.hoisted(() => ({
  appAccess: vi.fn(),
  enabledFor: vi.fn(),
  downloadFundLedger: vi.fn(),
}));

vi.mock('@/server/current', () => ({ appAccess }));
vi.mock('@/server/db', () => ({ getDb: () => ({ name: 'db' }) }));
vi.mock('@/server/flags', () => ({ flags: { enabledFor } }));
vi.mock('@/server/table-download', () => ({ downloadFundLedger }));

const USER = { id: 'persona-1', name: 'Rosa Inventada', email: 'rosa@ejemplo.test' };
const church = (role: 'TREASURER' | 'PASTOR') => ({ id: 'iglesia-1', name: 'Casa de Oración Inventada', role, status: 'ACTIVE' });
const FILE = 'Casa-de-Oración-Inventada-Protemplo-2026-11-01-a-2026-11-30.xlsx';
const FUND = '0b1d3b8e-6f0a-4a43-9d5f-3f4f4d9f1a11';

const post = (query = '', id = FUND) =>
  POST(new Request(`http://localhost/fondos/${id}/descargar${query}`, { method: 'POST' }), { params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  appAccess.mockResolvedValue({ ok: true, user: USER, church: church('TREASURER') });
  enabledFor.mockResolvedValue(new Set(['table-download']));
  downloadFundLedger.mockResolvedValue({ fileName: FILE, body: Readable.from([Buffer.from('PK-fondo')]) });
});

describe('la descarga del Libro del fondo filtrado', () => {
  it.each(['TREASURER', 'PASTOR'] as const)('entrega el archivo en flujo al %s, con su nombre y sin guardarlo en caché', async (role) => {
    appAccess.mockResolvedValue({ ok: true, user: USER, church: church(role) });

    const answer = await post('?sentido=sale&desde=2026-11-01&hasta=2026-11-30');

    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(answer.headers.get('content-disposition')).toContain(`filename*=UTF-8''Casa-de-Oraci%C3%B3n-Inventada-Protemplo-2026-11-01-a-2026-11-30.xlsx`);
    expect(answer.headers.get('cache-control')).toBe('no-store');
    expect(Buffer.from(await answer.arrayBuffer()).toString()).toBe('PK-fondo');
    expect(downloadFundLedger).toHaveBeenCalledWith({ name: 'db' }, USER.id, FUND, { sides: ['OUT'], from: '2026-11-01', to: '2026-11-30' });
  });

  it('lee los filtros como la pantalla del fondo e ignora los que no entiende', async () => {
    await post('?sentido=nada,entra&desde=2026-02-31&ministerio=m-1&tipo=gasto');

    expect(downloadFundLedger).toHaveBeenCalledWith({ name: 'db' }, USER.id, FUND, { sides: ['IN'] });
  });

  it('sin sesión no arma nada', async () => {
    appAccess.mockResolvedValue({ ok: false, redirectTo: '/login' });

    expect((await post()).status).toBe(401);
    expect(downloadFundLedger).not.toHaveBeenCalled();
  });

  it('con el aviso de privacidad sin aceptar, o sin iglesia, no arma nada', async () => {
    appAccess.mockResolvedValue({ ok: false, redirectTo: '/privacidad' });
    expect((await post()).status).toBe(403);
    appAccess.mockResolvedValue({ ok: true, user: USER, church: null });
    expect((await post()).status).toBe(403);
    expect(downloadFundLedger).not.toHaveBeenCalled();
  });

  it('con el flag apagado la ruta no existe', async () => {
    enabledFor.mockResolvedValue(new Set(['excel-export']));

    expect((await post()).status).toBe(404);
    expect(downloadFundLedger).not.toHaveBeenCalled();
  });

  it('con un fondo que no existe o no es de la iglesia responde 404', async () => {
    downloadFundLedger.mockRejectedValue(new NotFoundError('El fondo no existe.'));

    const answer = await post('', 'no-existe');

    expect(answer.status).toBe(404);
    expect(console.error).not.toHaveBeenCalled();
  });

  it('dice por qué si el servicio la rechaza, como una iglesia en revisión', async () => {
    downloadFundLedger.mockRejectedValue(new NotAllowedError('Su iglesia está en revisión: todavía no puede registrar nada.'));

    const answer = await post();

    expect(answer.status).toBe(403);
    expect(await answer.json()).toEqual({ error: 'Su iglesia está en revisión: todavía no puede registrar nada.' });
  });

  it('con más de 5.000 movimientos no entrega archivo y dice cuántos son', async () => {
    downloadFundLedger.mockRejectedValue(new TooManyRowsError('Son 6.214 movimientos; acote las fechas o los filtros para descargar hasta 5.000.'));

    const answer = await post();

    expect(answer.status).toBe(422);
    expect(await answer.json()).toEqual({ error: 'Son 6.214 movimientos; acote las fechas o los filtros para descargar hasta 5.000.' });
  });

  it('si el servicio falla, dice que no se pudo y deja el detalle en el registro del servidor', async () => {
    downloadFundLedger.mockRejectedValue(new Error('se cayó la base'));

    const answer = await post();

    expect(answer.status).toBe(500);
    expect(await answer.json()).toEqual({ error: 'No pudimos preparar el archivo. Intente de nuevo.' });
    expect(console.error).toHaveBeenCalled();
  });
});
