import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrintedSheet } from '@/domain/table-download';
import { NotAllowedError } from '@/server/treasury/context';
import { printLedgerAction } from './print-action';

const { requireAppAccess, printLedger } = vi.hoisted(() => ({ requireAppAccess: vi.fn(), printLedger: vi.fn() }));

vi.mock('@/server/current', () => ({ requireAppAccess }));
vi.mock('@/server/db', () => ({ getDb: () => ({ name: 'db' }) }));
vi.mock('@/server/table-download', () => ({ printLedger }));

const SHEET = { name: 'Libro', count: 1 } as PrintedSheet;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  requireAppAccess.mockResolvedValue({ user: { id: 'persona-1' }, church: { id: 'iglesia-1' } });
  printLedger.mockResolvedValue({ ok: true, sheet: SHEET });
});

describe('la acción que trae lo filtrado para imprimir', () => {
  it('entrega la hoja de quien la pide, leyendo los filtros como la pantalla e ignorando los que no entiende', async () => {
    const outcome = await printLedgerAction('tipo=nada,ofrenda&desde=2026-02-31&estado=talvez&ministerio=m-1');

    expect(outcome).toEqual({ state: 'ready', sheet: SHEET });
    expect(printLedger).toHaveBeenCalledWith({ name: 'db' }, 'persona-1', { kinds: ['OFFERING'], ministryId: 'm-1' });
  });

  it('con más de 5.000 devuelve el mensaje del tope y ninguna hoja', async () => {
    const error = 'Son 6.214 movimientos; acote las fechas o los filtros para descargar hasta 5.000.';
    printLedger.mockResolvedValue({ ok: false, error });

    expect(await printLedgerAction('')).toEqual({ state: 'limit', message: error });
  });

  it('dice por qué si el servicio la rechaza, como con el flag apagado o una iglesia en revisión', async () => {
    printLedger.mockRejectedValue(new NotAllowedError('Su iglesia está en revisión: todavía no puede registrar nada.'));

    expect(await printLedgerAction('')).toEqual({ state: 'error', message: 'Su iglesia está en revisión: todavía no puede registrar nada.' });
  });

  it('si algo falla, no cuenta por qué y deja intentar de nuevo', async () => {
    printLedger.mockRejectedValue(new Error('connection refused a 10.0.0.5'));

    expect(await printLedgerAction('')).toEqual({ state: 'error', message: 'No pudimos preparar el archivo. Intente de nuevo.' });
  });
});
