import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotAllowedError } from '@/server/treasury/context';
import { POST } from './route';

const { appAccess, enabledFor, exportChurch } = vi.hoisted(() => ({
  appAccess: vi.fn(),
  enabledFor: vi.fn(),
  exportChurch: vi.fn(),
}));

vi.mock('@/server/current', () => ({ appAccess }));
vi.mock('@/server/db', () => ({ getDb: () => ({ name: 'db' }) }));
vi.mock('@/server/flags', () => ({ flags: { enabledFor } }));
vi.mock('@/server/church-export', () => ({ exportChurch }));

const USER = { id: 'persona-1', name: 'Rosa Inventada', email: 'rosa@ejemplo.test' };
const church = (role: 'TREASURER' | 'PASTOR') => ({ id: 'iglesia-1', name: 'Casa de Oración Inventada', role, status: 'ACTIVE' });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  appAccess.mockResolvedValue({ ok: true, user: USER, church: church('TREASURER') });
  enabledFor.mockResolvedValue(new Set(['excel-export']));
  exportChurch.mockResolvedValue({ fileName: 'Casa-de-Oración-Inventada-2026-12-18.xlsx', body: Readable.from([Buffer.from('PK-archivo')]) });
});

describe('la descarga de la copia en Excel', () => {
  it.each(['TREASURER', 'PASTOR'] as const)('entrega el archivo en flujo al %s, con su nombre y sin guardarlo en caché', async (role) => {
    appAccess.mockResolvedValue({ ok: true, user: USER, church: church(role) });

    const answer = await POST();

    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(answer.headers.get('content-disposition')).toBe(
      `attachment; filename="Casa-de-Oracion-Inventada-2026-12-18.xlsx"; filename*=UTF-8''Casa-de-Oraci%C3%B3n-Inventada-2026-12-18.xlsx`,
    );
    expect(answer.headers.get('cache-control')).toBe('no-store');
    expect(Buffer.from(await answer.arrayBuffer()).toString()).toBe('PK-archivo');
    expect(exportChurch).toHaveBeenCalledWith({ name: 'db' }, USER.id);
  });

  it('sin sesión no arma nada', async () => {
    appAccess.mockResolvedValue({ ok: false, redirectTo: '/login' });

    expect((await POST()).status).toBe(401);
    expect(exportChurch).not.toHaveBeenCalled();
  });

  it('con el aviso de privacidad sin aceptar no arma nada', async () => {
    appAccess.mockResolvedValue({ ok: false, redirectTo: '/privacidad' });

    expect((await POST()).status).toBe(403);
    expect(exportChurch).not.toHaveBeenCalled();
  });

  it('sin iglesia no arma nada', async () => {
    appAccess.mockResolvedValue({ ok: true, user: USER, church: null });

    expect((await POST()).status).toBe(403);
    expect(exportChurch).not.toHaveBeenCalled();
  });

  it('con el flag apagado la ruta no existe', async () => {
    enabledFor.mockResolvedValue(new Set());

    expect((await POST()).status).toBe(404);
    expect(enabledFor).toHaveBeenCalledWith({ name: 'db' }, 'iglesia-1');
    expect(exportChurch).not.toHaveBeenCalled();
  });

  it('dice por qué si el servicio la rechaza, como una iglesia en revisión', async () => {
    exportChurch.mockRejectedValue(new NotAllowedError('Su iglesia está en revisión: todavía no puede registrar nada.'));

    const answer = await POST();

    expect(answer.status).toBe(403);
    expect(await answer.json()).toEqual({ error: 'Su iglesia está en revisión: todavía no puede registrar nada.' });
  });

  it('si el servicio falla, dice lo mismo que la tarjeta y deja el detalle en el registro del servidor', async () => {
    exportChurch.mockRejectedValue(new Error('se cayó la base'));

    const answer = await POST();

    expect(answer.status).toBe(500);
    expect(await answer.json()).toEqual({ error: 'No pudimos preparar el archivo. Intente de nuevo.' });
    expect(console.error).toHaveBeenCalled();
  });
});
