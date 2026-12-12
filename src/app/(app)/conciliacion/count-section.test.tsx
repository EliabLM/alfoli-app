import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { recordEnvelopeAction } from './actions';
import { CountSection } from './count-section';

vi.mock('./actions', () => ({
  recordEnvelopeAction: vi.fn(),
  recordCountTransferAction: vi.fn(),
  saveLooseCashAction: vi.fn(),
  deleteLooseCashAction: vi.fn(),
  noteCountedCashAction: vi.fn(),
  noteRealMoneyAction: vi.fn(),
}));
vi.mock('../libro/actions', () => ({}));
vi.mock('../miembros/actions', () => ({}));
vi.mock('../libro/record-entry', () => ({ RecordExpenseButton: () => null, useSavedExpense: () => undefined }));

afterEach(cleanup);

const EMPTY = { lines: [], total: 0n };
const previous = { balance: 0n, closed: null };

const show = (onSaved: () => void = () => {}) =>
  render(
    <CountSection
      reconciliationId="r1"
      count={{ envelopes: EMPTY, looseCash: EMPTY, transfers: { ...EMPTY, tithes: 0n, offerings: 0n, others: 0n, byAccount: [] }, expenses: EMPTY }}
      titheTotals={{ fortnight: { total: 0n, envelopes: 0n, transfers: 0n, reversals: 0n }, previous }}
      countedCash={{ counted: null, envelopes: 0n, offerings: 0n, others: { total: 0n, names: [] }, reversals: 0n, registered: 0n, status: 'UNNOTED', difference: null }}
      summary={{ tithes: 0n, offerings: 0n, fortnight: 0n, previous, total: 0n }}
      accounts={[]}
      realMoney={null}
      members={[]}
      canWrite
      reloading={{ status: 'ready', retry: () => {} }}
      onSaved={onSaved}
    />,
  );

describe('el sobre sin conexión (issue 281)', () => {
  it('dice que no sabe si se guardó y conserva lo escrito', async () => {
    vi.mocked(recordEnvelopeAction).mockRejectedValue(new TypeError('Failed to fetch'));
    show();
    const form = within(screen.getByRole('form', { name: 'Sobre de diezmo' }));
    fireEvent.click(form.getByRole('checkbox', { name: 'Anónimo' }));
    fireEvent.change(form.getByLabelText('Monto'), { target: { value: '5000' } });

    fireEvent.click(form.getByRole('button', { name: 'Guardar sobre' }));

    expect((await form.findByRole('alert')).textContent).toBe('No sabemos si se guardó. Cuando vuelva la conexión, guárdelo otra vez sin cerrar este formulario: no quedará repetido. Si lo cerró o recargó la página, revise primero si ya aparece.');
    expect(form.getByLabelText<HTMLInputElement>('Monto').value).toBe('5.000');
    expect(form.getByRole<HTMLInputElement>('checkbox', { name: 'Anónimo' }).checked).toBe(true);
  });
});

describe('repetir el sobre (issue 301)', () => {
  it('manda el mismo identificador mientras no haya respuesta', async () => {
    vi.mocked(recordEnvelopeAction).mockReset().mockRejectedValue(new TypeError('Failed to fetch'));
    show();
    const form = within(screen.getByRole('form', { name: 'Sobre de diezmo' }));
    fireEvent.click(form.getByRole('checkbox', { name: 'Anónimo' }));
    fireEvent.change(form.getByLabelText('Monto'), { target: { value: '5000' } });

    for (const attempt of [1, 2]) {
      fireEvent.click(form.getByRole('button', { name: 'Guardar sobre' }));
      await vi.waitFor(() => expect(recordEnvelopeAction).toHaveBeenCalledTimes(attempt));
      await form.findByRole('button', { name: 'Guardar sobre' });
    }

    const [first, second] = vi.mocked(recordEnvelopeAction).mock.calls.map(([, data]) => data.get('submissionId'));
    expect([first, second]).toEqual([expect.stringMatching(/^[0-9a-f-]{36}$/), first]);
  });
});

describe('el sobre que ya había quedado (issue 301)', () => {
  it('lo dice y vuelve a pedir el conteo', async () => {
    vi.mocked(recordEnvelopeAction).mockReset().mockResolvedValue({ error: 'El envío anterior sí quedó guardado.', done: 0, earlier: true });
    const onSaved = vi.fn();
    show(onSaved);
    const form = within(screen.getByRole('form', { name: 'Sobre de diezmo' }));

    fireEvent.click(form.getByRole('button', { name: 'Guardar sobre' }));

    await form.findByRole('alert');
    expect(onSaved).toHaveBeenCalledTimes(1);
  });
});
