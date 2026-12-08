import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FundTransferForm } from './transfer-forms';

/** Each refusal is numbered, so the second one can be waited for; `accept` saves instead. */
const server = vi.hoisted(() => ({ count: 0, accept: false }));

vi.mock('./actions', () => ({
  recordFundTransferAction: async () =>
    server.accept ? { error: null, done: 1 } : { error: `Rechazo ${++server.count}`, done: 0 },
  recordChannelTransferAction: vi.fn(),
}));

afterEach(cleanup);

describe('the channel of a refused transfer between funds (#147)', () => {
  const radio = (name: string) => screen.getByRole<HTMLInputElement>('radio', { name });

  it('keeps the chosen channel, also after a second refusal', async () => {
    render(<FundTransferForm funds={[{ id: 'f1', name: 'Ofrendas' }]} today="2026-12-08" onSaved={vi.fn()} />);
    const send = () => fireEvent.click(screen.getByRole('button', { name: 'Registrar traslado entre fondos' }));
    const checked = () => ({ cash: radio('Efectivo').checked, transfer: radio('Transferencia').checked });

    fireEvent.click(radio('Transferencia'));
    send();
    await screen.findByText('Rechazo 1');
    expect(checked()).toEqual({ cash: false, transfer: true });

    fireEvent.click(radio('Efectivo'));
    send();
    await screen.findByText('Rechazo 2');
    expect(checked()).toEqual({ cash: true, transfer: false });
  });

  it('leaves no channel checked once the transfer is saved', async () => {
    server.accept = true;
    const onSaved = vi.fn();
    render(<FundTransferForm funds={[{ id: 'f1', name: 'Ofrendas' }]} today="2026-12-08" onSaved={onSaved} />);
    fireEvent.click(radio('Transferencia'));
    fireEvent.click(screen.getByRole('button', { name: 'Registrar traslado entre fondos' }));
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());

    expect([radio('Efectivo').checked, radio('Transferencia').checked]).toEqual([false, false]);
  });
});
