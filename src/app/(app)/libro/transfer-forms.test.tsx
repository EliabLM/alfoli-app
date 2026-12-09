import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChannelTransferForm, FundTransferForm } from './transfer-forms';

/** Each refusal is numbered, so the second one can be waited for; `accept` saves instead. */
const server = vi.hoisted(() => ({ count: 0, accept: false, sent: [] as Record<string, FormDataEntryValue>[] }));

vi.mock('./actions', () => {
  const record = async (_state: unknown, form: FormData) => {
    server.sent.push(Object.fromEntries(form));
    return server.accept ? { error: null, done: 1 } : { error: `Rechazo ${++server.count}`, done: 0 };
  };
  return { recordFundTransferAction: record, recordChannelTransferAction: record };
});

afterEach(() => {
  cleanup();
  Object.assign(server, { count: 0, accept: false, sent: [] });
});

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

describe('the lists of a refused transfer (#152)', () => {
  const FUNDS = [{ id: 'f1', name: 'Ofrendas' }, { id: 'f2', name: 'Protemplo' }];
  const choose = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  async function saveTwice(button: string) {
    for (const refusal of [1, 2]) {
      fireEvent.click(screen.getByRole('button', { name: button }));
      await screen.findByText(`Rechazo ${refusal}`);
    }
    return server.sent[1];
  }

  it('between funds are sent as chosen when saved again without touching anything', async () => {
    render(<FundTransferForm funds={FUNDS} today="2026-12-08" onSaved={vi.fn()} />);
    choose('Fondo de origen', 'f1');
    choose('Fondo de destino', 'f2');
    expect(await saveTwice('Registrar traslado entre fondos')).toMatchObject({ fromFundId: 'f1', toFundId: 'f2' });
  });

  it('between channels are sent as chosen when saved again without touching anything', async () => {
    render(<ChannelTransferForm funds={FUNDS} today="2026-12-08" onSaved={vi.fn()} />);
    choose('Fondo', 'f2');
    choose('Medio de origen', 'CASH');
    choose('Medio de destino', 'TRANSFER');
    expect(await saveTwice('Registrar traslado entre medios')).toMatchObject({ fundId: 'f2', fromChannel: 'CASH', toChannel: 'TRANSFER' });
  });

  it('between funds start empty again once the transfer is saved', async () => {
    server.accept = true;
    const onSaved = vi.fn();
    render(<FundTransferForm funds={FUNDS} today="2026-12-08" onSaved={onSaved} />);
    choose('Fondo de origen', 'f1');
    fireEvent.click(screen.getByRole('button', { name: 'Registrar traslado entre fondos' }));
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());

    expect(screen.getByLabelText<HTMLSelectElement>('Fondo de origen').value).toBe('');
  });
});
