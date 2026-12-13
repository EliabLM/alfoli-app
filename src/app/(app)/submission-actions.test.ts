import { beforeEach, describe, expect, it, vi } from 'vitest';
import { revalidatePath } from 'next/cache';
import { recordCountTransferAction, recordEnvelopeAction, saveLooseCashAction } from './conciliacion/actions';
import { recordOutflowAction } from './fondos/actions';
import { INITIAL_FORM_STATE } from './form-state';
import { recordAccountTransferAction, recordExpenseAction, recordIncomeAction } from './libro/actions';

const service = vi.hoisted(() => ({
  recordIncome: vi.fn(),
  recordExpense: vi.fn(),
  recordAccountTransfer: vi.fn(),
  recordEnvelope: vi.fn(),
  recordLooseCash: vi.fn(),
  recordCountTransfer: vi.fn(),
  recordOutflow: vi.fn(),
}));

const errors = vi.hoisted(() => {
  class TreasuryError extends Error {
    errors = [this.message];
  }
  return { TreasuryError, EarlierSubmissionError: class extends TreasuryError {} };
});

vi.mock('@/server/treasury', () => ({ ...service, ...errors }));
vi.mock('@/server/current', () => ({ requireAppAccess: async () => ({ user: { id: 'u1' } }) }));
vi.mock('@/server/db', () => ({ getDb: () => ({}) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const ID = '00000000-0000-4000-8000-000000000001';

beforeEach(() => vi.clearAllMocks());

describe('el identificador del envío llega al servicio (issue 301)', () => {
  it.each([
    ['ingreso', recordIncomeAction, service.recordIncome],
    ['gasto', recordExpenseAction, service.recordExpense],
    ['traslado entre cuentas', recordAccountTransferAction, service.recordAccountTransfer],
    ['sobre', recordEnvelopeAction, service.recordEnvelope],
    ['ofrenda en efectivo', saveLooseCashAction, service.recordLooseCash],
    ['transferencia del conteo', recordCountTransferAction, service.recordCountTransfer],
  ])('%s', async (_, action, record) => {
    const form = new FormData();
    form.set('submissionId', ID);

    await action(INITIAL_FORM_STATE, form);

    expect(record.mock.calls[0][2]).toMatchObject({ submissionId: ID });
  });

  it('salida de un fondo (issue 305)', async () => {
    const form = new FormData();
    form.set('submissionId', ID);
    form.set('fundId', 'f-1');

    await recordOutflowAction(INITIAL_FORM_STATE, form);

    expect(service.recordOutflow.mock.calls[0][3]).toMatchObject({ submissionId: ID });
  });
});

describe('una salida que ya había quedado guardada (issue 305)', () => {
  it('avisa para que la pantalla vuelva a pedir, sin recargar la ruta (issue 262)', async () => {
    service.recordOutflow.mockRejectedValueOnce(new errors.EarlierSubmissionError('El envío anterior sí quedó guardado'));
    const form = new FormData();
    form.set('fundId', 'f-1');

    const state = await recordOutflowAction(INITIAL_FORM_STATE, form);

    expect(state).toMatchObject({ error: 'El envío anterior sí quedó guardado', earlier: true });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
