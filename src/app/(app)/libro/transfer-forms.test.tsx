import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountTransferForm } from './transfer-forms';

const server = vi.hoisted(() => ({ count: 0, accept: false, offline: false, warnings: [] as string[], sent: [] as Record<string, FormDataEntryValue>[], earlier: false }));

vi.mock('./actions', () => {
  const record = async (_state: unknown, form: FormData) => {
    server.sent.push(Object.fromEntries(form));
    if (server.offline) throw new TypeError('Failed to fetch');
    if (server.earlier) return { error: 'El envío anterior sí quedó guardado.', done: 0, earlier: true };
    return server.accept ? { error: null, done: server.sent.length, warnings: server.warnings } : { error: `Rechazo ${++server.count}`, done: 0 };
  };
  return { recordAccountTransferAction: record };
});

afterEach(() => {
  cleanup();
  Object.assign(server, { count: 0, accept: false, offline: false, warnings: [], sent: [], earlier: false });
});

const FUNDS = [
  { id: 'f-gn', name: 'General', kind: 'GENERAL' as const },
  { id: 'f-pt', name: 'Protemplo', kind: 'REGULAR' as const },
];
const ACCOUNTS = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH' as const, active: true, balance: 5_000_000n },
  { id: 'a-nt', name: 'Nequi del tesorero', kind: 'REGULAR' as const, active: true, balance: 30_000_000n },
  { id: 'a-np', name: 'Nequi del pastor', kind: 'REGULAR' as const, active: true, balance: 0n },
  { id: 'a-old', name: 'Cuenta vieja', kind: 'REGULAR' as const, active: false, balance: 0n },
];

async function saveTwice(button: string) {
  for (const refusal of [1, 2]) {
    fireEvent.click(screen.getByRole('button', { name: button }));
    await screen.findByText(`Rechazo ${refusal}`);
  }
  return server.sent[1];
}

describe('the transfer between accounts (spec 155, issue 158)', () => {
  const BUTTON = 'Registrar traslado entre cuentas';
  const group = (name: string) => within(screen.getByRole('radiogroup', { name }));
  const renderForm = (onSaved = vi.fn()) => {
    render(<AccountTransferForm funds={FUNDS} accounts={ACCOUNTS} today="2026-12-08" onSaved={onSaved} />);
    return onSaved;
  };

  it('says what it does, and offers the active accounts with their balances on both sides', () => {
    renderForm();

    expect(screen.getByText('De su Nequi al del pastor, o consignar el efectivo. El total no cambia.')).toBeTruthy();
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

  it('moves the money of the fund General: there is no fund to choose (issue 173)', async () => {
    renderForm();
    expect(screen.queryByLabelText('Fondo')).toBeNull();
    fireEvent.click(group('Cuenta de origen').getByRole('radio', { name: /^Nequi del tesorero/ }));
    fireEvent.click(group('Cuenta de destino').getByRole('radio', { name: /^Nequi del pastor/ }));
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: BUTTON }));

    await screen.findByText('Rechazo 1');
    expect(server.sent[0]).toMatchObject({ fundId: 'f-gn' });
  });

  it('asks for both accounts before going to the server', () => {
    renderForm();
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
    fireEvent.click(screen.getByRole('button', { name: BUTTON }));
    await screen.findByText('Rechazo 1');
    expect(server.sent[0]).toMatchObject({ fundId: 'f-gn', fromAccountId: 'a-ef', toAccountId: 'a-np', amount: '60.000', date: '2026-12-08' });
  });

  it('keeps what was chosen after a refusal', async () => {
    renderForm();
    fireEvent.click(group('Cuenta de origen').getByRole('radio', { name: /^Nequi del tesorero/ }));
    fireEvent.click(group('Cuenta de destino').getByRole('radio', { name: /^Nequi del pastor/ }));
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '1000' } });

    expect(await saveTwice(BUTTON)).toMatchObject({ fundId: 'f-gn', fromAccountId: 'a-nt', toAccountId: 'a-np' });
  });

  it('says what was moved once saved, with the warnings of the server, and starts again', async () => {
    server.accept = true;
    server.warnings = ['Este traslado deja «Nequi del tesorero» en −$1.000.'];
    const onSaved = renderForm();
    fireEvent.click(group('Cuenta de origen').getByRole('radio', { name: /^Nequi del tesorero/ }));
    fireEvent.click(group('Cuenta de destino').getByRole('radio', { name: /^Nequi del pastor/ }));
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '200000' } });
    fireEvent.click(screen.getByRole('button', { name: BUTTON }));

    await vi.waitFor(() =>
      expect(onSaved).toHaveBeenCalledWith('Traslado registrado: $200.000 de Nequi del tesorero a Nequi del pastor.', [
        'Este traslado deja «Nequi del tesorero» en −$1.000.',
      ]),
    );
    await waitFor(() => {
      expect(screen.getByLabelText<HTMLInputElement>('Monto').value).toBe('');
      expect(screen.getAllByRole<HTMLInputElement>('radio').some((input) => input.checked)).toBe(false);
    });
  });
});

describe('el traslado entre cuentas sin conexión (issue 281)', () => {
  it('dice que no sabe si se guardó y conserva lo escrito', async () => {
    server.offline = true;
    render(<AccountTransferForm funds={FUNDS} accounts={ACCOUNTS} today="2026-12-08" initial={{ from: 'a-ef', to: 'a-nt' }} onSaved={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '5000' } });
    fireEvent.change(screen.getByLabelText('Concepto (opcional)'), { target: { value: 'Consignación inventada' } });

    fireEvent.click(screen.getByRole('button', { name: 'Registrar traslado entre cuentas' }));

    expect((await screen.findByRole('alert')).textContent).toBe('No sabemos si se guardó. Cuando vuelva la conexión, guárdelo otra vez sin cerrar este formulario: no quedará repetido. Si lo cerró o recargó la página, revise primero si ya aparece.');
    expect(screen.getByLabelText<HTMLInputElement>('Monto').value).toBe('5.000');
    expect(screen.getByLabelText<HTMLInputElement>('Concepto (opcional)').value).toBe('Consignación inventada');
  });
});

describe('repetir el traslado entre cuentas (issue 301)', () => {
  it('manda el mismo identificador mientras no haya respuesta', async () => {
    server.offline = true;
    render(<AccountTransferForm funds={FUNDS} accounts={ACCOUNTS} today="2026-12-08" initial={{ from: 'a-ef', to: 'a-nt' }} onSaved={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '5000' } });

    for (const attempt of [1, 2]) {
      fireEvent.click(screen.getByRole('button', { name: 'Registrar traslado entre cuentas' }));
      await vi.waitFor(() => expect(server.sent).toHaveLength(attempt));
      await screen.findByRole('button', { name: 'Registrar traslado entre cuentas' });
    }

    expect(server.sent.map((data) => data.submissionId)).toEqual([
      expect.stringMatching(/^[0-9a-f-]{36}$/),
      server.sent[0].submissionId,
    ]);
  });
});

describe('el traslado que ya había quedado (issue 301)', () => {
  it('lo dice y vuelve a pedir el libro', async () => {
    server.earlier = true;
    const onEarlier = vi.fn();
    render(
      <AccountTransferForm funds={FUNDS} accounts={ACCOUNTS} today="2026-12-08" initial={{ from: 'a-ef', to: 'a-nt' }} onSaved={vi.fn()} onEarlier={onEarlier} />,
    );
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '5000' } });

    fireEvent.click(screen.getByRole('button', { name: 'Registrar traslado entre cuentas' }));

    await screen.findByRole('alert');
    expect(onEarlier).toHaveBeenCalledTimes(1);
  });
});

describe('una sola reacción por guardado aceptado (issue 269)', () => {
  it('el traslado entre cuentas avisa una vez por guardado', async () => {
    server.accept = true;
    const onSaved = vi.fn();
    render(<AccountTransferForm funds={FUNDS} accounts={ACCOUNTS} today="2026-12-08" onSaved={() => onSaved()} />);
    const side = (name: string) => within(screen.getByRole('radiogroup', { name }));

    for (const [attempt, from, to] of [
      [1, /^Nequi del tesorero/, /^Nequi del pastor/],
      [2, /^Efectivo/, /^Nequi del tesorero/],
    ] as const) {
      fireEvent.click(side('Cuenta de origen').getByRole('radio', { name: from }));
      fireEvent.click(side('Cuenta de destino').getByRole('radio', { name: to }));
      fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '1000' } });
      fireEvent.click(screen.getByRole('button', { name: 'Registrar traslado entre cuentas' }));
      await vi.waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('Monto').value).toBe(''));
      await screen.findByRole('button', { name: 'Registrar traslado entre cuentas' });
      expect(onSaved).toHaveBeenCalledTimes(attempt);
    }
  });
});
