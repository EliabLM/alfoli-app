import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TooManyRowsError } from '@/server/download';
import { NotAllowedError } from '@/server/treasury/context';
import { POST } from './route';

const { appAccess, enabledFor, downloadMembers } = vi.hoisted(() => ({
  appAccess: vi.fn(),
  enabledFor: vi.fn(),
  downloadMembers: vi.fn(),
}));

vi.mock('@/server/current', () => ({ appAccess }));
vi.mock('@/server/db', () => ({ getDb: () => ({ name: 'db' }) }));
vi.mock('@/server/flags', () => ({ flags: { enabledFor } }));
vi.mock('@/server/table-download', () => ({ downloadMembers }));

const USER = { id: 'persona-1', name: 'Rosa Inventada', email: 'rosa@ejemplo.test' };
const church = (role: 'TREASURER' | 'PASTOR') => ({ id: 'iglesia-1', name: 'Casa de Oración Inventada', role, status: 'ACTIVE' });
const FILE = 'Casa-de-Oración-Inventada-Miembros.xlsx';

const post = (query = '') => POST(new Request(`http://localhost/miembros/descargar${query}`, { method: 'POST' }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  appAccess.mockResolvedValue({ ok: true, user: USER, church: church('TREASURER') });
  enabledFor.mockResolvedValue(new Set(['table-download']));
  downloadMembers.mockResolvedValue({ fileName: FILE, body: Readable.from([Buffer.from('PK-miembros')]) });
});

describe('la descarga de Miembros filtrados', () => {
  it.each(['TREASURER', 'PASTOR'] as const)('entrega el archivo en flujo al %s, con su nombre y sin guardarlo en caché', async (role) => {
    appAccess.mockResolvedValue({ ok: true, user: USER, church: church(role) });

    const answer = await post('?buscar=ana&estado=activos');

    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(answer.headers.get('content-disposition')).toContain(`filename*=UTF-8''Casa-de-Oraci%C3%B3n-Inventada-Miembros.xlsx`);
    expect(answer.headers.get('cache-control')).toBe('no-store');
    expect(Buffer.from(await answer.arrayBuffer()).toString()).toBe('PK-miembros');
    expect(downloadMembers).toHaveBeenCalledWith({ name: 'db' }, USER.id, { search: 'ana', status: 'ACTIVE' });
  });

  it('lee los filtros como la pantalla de Miembros e ignora los que no entiende', async () => {
    await post('?estado=todos&desde=2026-11-01&tipo=gasto');

    expect(downloadMembers).toHaveBeenCalledWith({ name: 'db' }, USER.id, {});
  });

  it('sin sesión no arma nada', async () => {
    appAccess.mockResolvedValue({ ok: false, redirectTo: '/login' });

    expect((await post()).status).toBe(401);
    expect(downloadMembers).not.toHaveBeenCalled();
  });

  it('con el aviso de privacidad sin aceptar, o sin iglesia, no arma nada', async () => {
    appAccess.mockResolvedValue({ ok: false, redirectTo: '/privacidad' });
    expect((await post()).status).toBe(403);
    appAccess.mockResolvedValue({ ok: true, user: USER, church: null });
    expect((await post()).status).toBe(403);
    expect(downloadMembers).not.toHaveBeenCalled();
  });

  it('con el flag apagado la ruta no existe', async () => {
    enabledFor.mockResolvedValue(new Set(['excel-export']));

    expect((await post()).status).toBe(404);
    expect(downloadMembers).not.toHaveBeenCalled();
  });

  it('dice por qué si el servicio la rechaza, como una iglesia en revisión', async () => {
    downloadMembers.mockRejectedValue(new NotAllowedError('Su iglesia está en revisión: todavía no puede registrar nada.'));

    const answer = await post();

    expect(answer.status).toBe(403);
    expect(await answer.json()).toEqual({ error: 'Su iglesia está en revisión: todavía no puede registrar nada.' });
  });

  it('con más de 5.000 miembros no entrega archivo y dice cuántos son', async () => {
    downloadMembers.mockRejectedValue(new TooManyRowsError('Son 6.214 miembros; acote las fechas o los filtros para descargar hasta 5.000.'));

    const answer = await post();

    expect(answer.status).toBe(422);
    expect(await answer.json()).toEqual({ error: 'Son 6.214 miembros; acote las fechas o los filtros para descargar hasta 5.000.' });
  });

  it('si el servicio falla, dice que no se pudo y deja el detalle en el registro del servidor', async () => {
    downloadMembers.mockRejectedValue(new Error('se cayó la base'));

    const answer = await post();

    expect(answer.status).toBe(500);
    expect(await answer.json()).toEqual({ error: 'No pudimos preparar el archivo. Intente de nuevo.' });
    expect(console.error).toHaveBeenCalled();
  });
});
