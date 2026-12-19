import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrintedMembersSheet } from '@/domain/table-download';
import { NotAllowedError } from '@/server/treasury/context';
import { printMembersAction } from './print-action';

const { requireAppAccess, printMembers } = vi.hoisted(() => ({ requireAppAccess: vi.fn(), printMembers: vi.fn() }));

vi.mock('@/server/current', () => ({ requireAppAccess }));
vi.mock('@/server/db', () => ({ getDb: () => ({ name: 'db' }) }));
vi.mock('@/server/table-download', () => ({ printMembers }));

const SHEET = { name: 'Miembros', count: 1 } as PrintedMembersSheet;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  requireAppAccess.mockResolvedValue({ user: { id: 'persona-1' }, church: { id: 'iglesia-1' } });
  printMembers.mockResolvedValue({ ok: true, sheet: SHEET });
});

describe('la acción que trae los Miembros filtrados para imprimir', () => {
  it('entrega la hoja de quien la pide, leyendo los filtros como la pantalla e ignorando los que no entiende', async () => {
    const outcome = await printMembersAction('buscar=ana&estado=desactivados&desde=2026-11-01');

    expect(outcome).toEqual({ state: 'ready', sheet: SHEET });
    expect(printMembers).toHaveBeenCalledWith({ name: 'db' }, 'persona-1', { search: 'ana', status: 'INACTIVE' });
  });

  it('con más de 5.000 devuelve el mensaje del tope y ninguna hoja', async () => {
    const error = 'Son 6.214 miembros; acote las fechas o los filtros para descargar hasta 5.000.';
    printMembers.mockResolvedValue({ ok: false, error });

    expect(await printMembersAction('')).toEqual({ state: 'limit', message: error });
  });

  it('dice por qué si el servicio la rechaza, como con el flag apagado o una iglesia en revisión', async () => {
    printMembers.mockRejectedValue(new NotAllowedError('Su iglesia está en revisión: todavía no puede registrar nada.'));

    expect(await printMembersAction('')).toEqual({ state: 'error', message: 'Su iglesia está en revisión: todavía no puede registrar nada.' });
  });

  it('si algo falla, no cuenta por qué y deja intentar de nuevo', async () => {
    printMembers.mockRejectedValue(new Error('connection refused a 10.0.0.5'));

    expect(await printMembersAction('')).toEqual({ state: 'error', message: 'No pudimos preparar el archivo. Intente de nuevo.' });
  });
});
