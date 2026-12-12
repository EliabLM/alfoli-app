import { beforeEach, describe, expect, it, vi } from 'vitest';
import { recordCountTransferAction, recordEnvelopeAction, saveLooseCashAction } from './conciliacion/actions';
import { INITIAL_FORM_STATE } from './form-state';
import { recordAccountTransferAction, recordExpenseAction, recordIncomeAction } from './libro/actions';

const service = vi.hoisted(() => ({
  recordIncome: vi.fn(),
  recordExpense: vi.fn(),
  recordAccountTransfer: vi.fn(),
  recordEnvelope: vi.fn(),
  recordLooseCash: vi.fn(),
  recordCountTransfer: vi.fn(),
}));

vi.mock('@/server/treasury', () => ({ ...service, TreasuryError: class extends Error {}, EarlierSubmissionError: class extends Error {} }));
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
});
