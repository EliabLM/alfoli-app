import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountTransferForm, FundTransferForm } from './transfer-forms';

/** Each refusal is numbered, so the second one can be waited for; `accept` saves instead. */
const server = vi.hoisted(() => ({ count: 0, accept: false, warnings: [] as string[], sent: [] as Record<string, FormDataEntryValue>[] }));

vi.mock('./actions', () => {
  const record = async (_state: unknown, form: FormData) => {
    server.sent.push(Object.fromEntries(form));
    return server.accept ? { error: null, done: 1, warnings: server.warnings } : { error: `Rechazo ${++server.count}`, done: 0 };
  };
  return { recordFundTransferAction: record, recordAccountTransferAction: record };
});

afterEach(() => {
  cleanup();
  Object.assign(server, { count: 0, accept: false, warnings: [], sent: [] });
});

const FUNDS = [{ id: 'f1', name: 'Ofrendas' }, { id: 'f2', name: 'Protemplo' }];
const ACCOUNTS = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH' as const, active: true, balance: 5_000_000n },
  { id: 'a-nt', name: 'Nequi del tesorero', kind: 'REGULAR' as const, active: true, balance: 30_000_000n },
  { id: 'a-np', name: 'Nequi del pastor', kind: 'REGULAR' as const, active: true, balance: 0n },
  { id: 'a-old', name: 'Cuenta vieja', kind: 'REGULAR' as const, active: false, balance: 0n },
];
const choose = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function saveTwice(button: string) {
  for (const refusal of [1, 2]) {
    fireEvent.click(screen.getByRole('button', { name: button }));
    await screen.findByText(`Rechazo ${refusal}`);
  }
  return server.sent[1];
}

describe('the account of a transfer between funds (#147, spec 155)', () => {
  const radio = (name: RegExp) => screen.getByRole<HTMLInputElement>('radio', { name });
  const checked = () => screen.getAllByRole<HTMLInputElement>('radio').filter((input) => input.checked).map((input) => input.value);

  it('proposes Efectivo and keeps the chosen account, also after a second refusal', async () => {
    render(<FundTransferForm funds={FUNDS} accounts={ACCOUNTS} today="2026-12-08" onSaved={vi.fn()} />);
    expect(checked()).toEqual(['a-ef']);
    const send = () => fireEvent.click(screen.getByRole('button', { name: 'Registrar traslado entre fondos' }));

    fireEvent.click(radio(/^Nequi del tesorero/));
    send();
    await screen.findByText('Rechazo 1');
    expect(checked()).toEqual(['a-nt']);

    fireEvent.click(radio(/^Efectivo/));
    send();
    await screen.findByText('Rechazo 2');
    expect(checked()).toEqual(['a-ef']);
    expect(server.sent[1]).toMatchObject({ accountId: 'a-ef' });
  });

  it('goes back to Efectivo once the transfer is saved', async () => {
    server.accept = true;
    const onSaved = vi.fn();
    render(<FundTransferForm funds={FUNDS} accounts={ACCOUNTS} today="2026-12-08" onSaved={onSaved} />);
    fireEvent.click(radio(/^Nequi del pastor/));
    fireEvent.click(screen.getByRole('button', { name: 'Registrar traslado entre fondos' }));
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());

    expect(checked()).toEqual(['a-ef']);
  });
});

describe('the lists of a refused transfer between funds (#152)', () => {
  it('are sent as chosen when saved again without touching anything', async () => {
    render(<FundTransferForm funds={FUNDS} accounts={ACCOUNTS} today="2026-12-08" onSaved={vi.fn()} />);
    choose('Fondo de origen', 'f1');
    choose('Fondo de destino', 'f2');
    expect(await saveTwice('Registrar traslado entre fondos')).toMatchObject({ fromFundId: 'f1', toFundId: 'f2' });
  });

  it('start empty again once the transfer is saved', async () => {
    server.accept = true;
    const onSaved = vi.fn();
    render(<FundTransferForm funds={FUNDS} accounts={ACCOUNTS} today="2026-12-08" onSaved={onSaved} />);
    choose('Fondo de origen', 'f1');
    fireEvent.click(screen.getByRole('button', { name: 'Registrar traslado entre fondos' }));
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());

    expect(screen.getByLabelText<HTMLSelectElement>('Fondo de origen').value).toBe('');
  });
});

describe('the transfer between accounts (spec 155, issue 158)', () => {
  const BUTTON = 'Registrar traslado entre cuentas';
  const group = (name: string) => within(screen.getByRole('radiogroup', { name }));
  const renderForm = (onSaved = vi.fn()) => {
    render(<AccountTransferForm funds={FUNDS} accounts={ACCOUNTS} today="2026-12-08" onSaved={onSaved} />);
    return onSaved;
  };

  it('says what it does, and offers the active accounts with their balances on both sides', () => {
    renderForm();

    expect(screen.getByText('De su Nequi al del pastor, o consignar el efectivo. El fondo y el total no cambian.')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Concepto (opcional)').placeholder).toBe('Ej.: paso del Nequi del tesorero al del pastor');
    for (const side of ['Cuenta de origen', 'Cuenta de destino']) {
      expect(group(side).getAllByRole('radio').map((input) => input.closest('label')?.textContent)).toEqual([
        'Efectivo Saldo $50.000',
        'Nequi del tesorero Saldo $300.000',
        'Nequi del pastor Saldo $0',
      ]);
    }
  });

  it('does not let the account of origin be the destination', () => {
    renderForm();
    fireEvent.click(group('Cuenta de origen').getByRole('radio', { name: /^Nequi del tesorero/ }));

    const same = group('Cuenta de destino').getByRole<HTMLInputElement>('radio', { name: /^Nequi del tesorero/ });
    expect(same.disabled).toBe(true);
    expect(same.closest('label')?.textContent).toBe('Nequi del tesorero Es la de origen');
  });

  it('asks for both accounts before going to the server', () => {
    renderForm();
    choose('Fondo', 'f1');
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: BUTTON }));

    expect(screen.getByText('Elija la cuenta de origen.')).toBeTruthy();
    expect(screen.getByText('Elija la cuenta de destino.')).toBeTruthy();
    expect(server.sent).toEqual([]);
  });

  it('warns when it leaves the account of origin below zero, and lets it be saved', async () => {
    renderForm();
    fireEvent.click(group('Cuenta de origen').getByRole('radio', { name: /^Efectivo/ }));
    fireEvent.click(group('Cuenta de destino').getByRole('radio', { name: /^Nequi del pastor/ }));
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '60000' } });

    expect(screen.getByRole('status').textContent).toBe('Este traslado deja «Efectivo» en −$10.000. Puede registrarlo igual.');
    choose('Fondo', 'f1');
    fireEvent.click(screen.getByRole('button', { name: BUTTON }));
    await screen.findByText('Rechazo 1');
    expect(server.sent[0]).toMatchObject({ fundId: 'f1', fromAccountId: 'a-ef', toAccountId: 'a-np', amount: '60.000', date: '2026-12-08' });
  });

  it('keeps what was chosen after a refusal', async () => {
    renderForm();
    choose('Fondo', 'f2');
    fireEvent.click(group('Cuenta de origen').getByRole('radio', { name: /^Nequi del tesorero/ }));
    fireEvent.click(group('Cuenta de destino').getByRole('radio', { name: /^Nequi del pastor/ }));
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '1000' } });

    expect(await saveTwice(BUTTON)).toMatchObject({ fundId: 'f2', fromAccountId: 'a-nt', toAccountId: 'a-np' });
  });

  it('says what was moved once saved, with the warnings of the server, and starts again', async () => {
    server.accept = true;
    server.warnings = ['Este traslado deja «Nequi del tesorero» en −$1.000.'];
    const onSaved = renderForm();
    choose('Fondo', 'f1');
    fireEvent.click(group('Cuenta de origen').getByRole('radio', { name: /^Nequi del tesorero/ }));
    fireEvent.click(group('Cuenta de destino').getByRole('radio', { name: /^Nequi del pastor/ }));
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '200000' } });
    fireEvent.click(screen.getByRole('button', { name: BUTTON }));

    await vi.waitFor(() =>
      expect(onSaved).toHaveBeenCalledWith('Traslado registrado: $200.000 de Nequi del tesorero a Nequi del pastor.', [
        'Este traslado deja «Nequi del tesorero» en −$1.000.',
      ]),
    );
    expect(screen.getByLabelText<HTMLInputElement>('Monto').value).toBe('');
    expect(screen.getAllByRole<HTMLInputElement>('radio').some((input) => input.checked)).toBe(false);
  });
});
