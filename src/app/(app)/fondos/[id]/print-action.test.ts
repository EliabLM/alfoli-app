import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrintedSheet } from '@/domain/table-download';
import { NotFoundError } from '@/server/download';
import { NotAllowedError } from '@/server/treasury/context';
import { printFundLedgerAction } from './print-action';

const { requireAppAccess, printFundLedger } = vi.hoisted(() => ({ requireAppAccess: vi.fn(), printFundLedger: vi.fn() }));

vi.mock('@/server/current', () => ({ requireAppAccess }));
vi.mock('@/server/db', () => ({ getDb: () => ({ name: 'db' }) }));
vi.mock('@/server/table-download', () => ({ printFundLedger }));

const SHEET = { name: 'Libro del fondo', count: 1 } as PrintedSheet;
const FUND = 'fondo-1';

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  requireAppAccess.mockResolvedValue({ user: { id: 'persona-1' }, church: { id: 'iglesia-1' } });
  printFundLedger.mockResolvedValue({ ok: true, sheet: SHEET });
});

describe('la acción que trae lo filtrado del Libro del fondo para imprimir', () => {
  it('entrega la hoja de quien la pide, leyendo los filtros como la pantalla del fondo e ignorando los que no entiende', async () => {
    const outcome = await printFundLedgerAction(FUND, 'sentido=nada,sale&desde=2026-02-31&hasta=2026-11-30&tipo=gasto');

    expect(outcome).toEqual({ state: 'ready', sheet: SHEET });
    expect(printFundLedger).toHaveBeenCalledWith({ name: 'db' }, 'persona-1', FUND, { sides: ['OUT'], to: '2026-11-30' });
  });

  it('con más de 5.000 devuelve el mensaje del tope y ninguna hoja', async () => {
    const error = 'Son 6.214 movimientos; acote las fechas o los filtros para descargar hasta 5.000.';
    printFundLedger.mockResolvedValue({ ok: false, error });

    expect(await printFundLedgerAction(FUND, '')).toEqual({ state: 'limit', message: error });
  });

  it('dice por qué si el servicio la rechaza, como con el flag apagado o una iglesia en revisión', async () => {
    printFundLedger.mockRejectedValue(new NotAllowedError('Su iglesia está en revisión: todavía no puede registrar nada.'));

    expect(await printFundLedgerAction(FUND, '')).toEqual({ state: 'error', message: 'Su iglesia está en revisión: todavía no puede registrar nada.' });
  });

  it('con un fondo que no existe lo dice', async () => {
    printFundLedger.mockRejectedValue(new NotFoundError('El fondo no existe.'));

    expect(await printFundLedgerAction(FUND, '')).toEqual({ state: 'error', message: 'El fondo no existe.' });
  });

  it('si algo falla, no cuenta por qué y deja intentar de nuevo', async () => {
    printFundLedger.mockRejectedValue(new Error('connection refused a 10.0.0.5'));

    expect(await printFundLedgerAction(FUND, '')).toEqual({ state: 'error', message: 'No pudimos preparar el archivo. Intente de nuevo.' });
  });
});
