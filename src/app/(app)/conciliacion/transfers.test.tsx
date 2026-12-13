import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Transfers } from './transfers';

const REFUSAL = 'El concepto debe tener como máximo 200 caracteres.';

const network = vi.hoisted(() => ({ down: false, ids: [] as unknown[], earlier: false, accept: false }));

vi.mock('./actions', () => ({
  recordCountTransferAction: async (_state: unknown, form: FormData) => {
    network.ids.push(form.get('submissionId'));
    if (network.down) throw new TypeError('Failed to fetch');
    if (network.earlier) return { error: 'El envío anterior sí quedó guardado.', done: 0, earlier: true };
    if (network.accept) return { error: null, done: network.ids.length };
    return { error: 'El concepto debe tener como máximo 200 caracteres.', done: 0 };
  },
}));
vi.mock('../libro/actions', () => ({}));
vi.mock('../miembros/actions', () => ({}));

afterEach(cleanup);
afterEach(() => {
  network.down = false;
  network.ids = [];
  network.earlier = false;
  network.accept = false;
});

const account = (id: string, name: string, balance: bigint) => ({ id, name, kind: 'REGULAR' as const, active: true, balance });
const accounts = [
  { ...account('a-ef', 'Efectivo', 0n), kind: 'CASH' as const },
  account('a-nt', 'Nequi del tesorero', 20_000_000n),
  account('a-np', 'Nequi del pastor', 0n),
];
const NOTHING = { lines: [], total: 0n, tithes: 0n, offerings: 0n, others: 0n, byAccount: [] };

const show = (props: Partial<Parameters<typeof Transfers>[0]> = {}) =>
  render(
    <Transfers
      reconciliationId="r1"
      transfers={NOTHING}
      accounts={accounts}
      members={[]}
      canWrite
      reloading={{ status: 'ready', retry: vi.fn() }}
      onSaved={vi.fn()}
      {...props}
    />,
  );

describe('the account of a transfer of the count (spec 155)', () => {
  const radio = (name: RegExp) => screen.getByRole<HTMLInputElement>('radio', { name });

  it('offers the active digital accounts, with «Nequi del tesorero» proposed', () => {
    show();

    const group = screen.getByRole('radiogroup', { name: 'Cuenta a la que llegó' });
    expect(group.textContent).not.toContain('Efectivo');
    expect([radio(/^Nequi del tesorero/).checked, radio(/^Nequi del pastor/).checked]).toEqual([true, false]);
  });

  it('without a digital account says why there is no form, with the way to Cuentas', () => {
    show({ accounts: [accounts[0]] });

    expect(screen.getByRole('alert').textContent).toContain(
      'No hay cuentas digitales activas, así que no se puede anotar una transferencia.',
    );
    expect(screen.getByRole('link', { name: 'Crear o reactivar una en Cuentas' }).getAttribute('href')).toBe('/cuentas');
    expect(screen.queryByRole('button', { name: 'Guardar transferencia' })).toBeNull();
  });

  it('says where each one arrived, and what arrived in each account', () => {
    show({
      canWrite: false,
      transfers: {
        ...NOTHING,
        lines: [
          {
            id: 'e1',
            date: '2026-11-30',
            concept: 'Diezmo',
            amount: 20_000_000n,
            memberName: 'Marta Inventada',
            anonymous: false,
            kind: 'TITHE',
            fundName: 'Diezmos',
            fromCount: true,
            accountName: 'Nequi del pastor',
          },
        ],
        total: 20_000_000n,
        tithes: 20_000_000n,
        byAccount: [
          { accountId: 'a-nt', name: 'Nequi del tesorero', total: 0n },
          { accountId: 'a-np', name: 'Nequi del pastor', total: 20_000_000n },
        ],
      },
    });

    expect(screen.getByRole('listitem').textContent).toContain('Diezmo · Llegó a Nequi del pastor');
    const totals = screen.getByTestId('transfers-by-account').textContent;
    expect(totals).toContain('En Nequi del tesorero$0');
    expect(totals).toContain('En Nequi del pastor$200.000');
    expect(totals).toContain('Total transferencias$200.000');
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });
});

describe('the kind of a refused transfer of the count (#147)', () => {
  const radio = (name: string) => screen.getByRole<HTMLInputElement>('radio', { name });

  it('keeps «Ofrenda» checked', async () => {
    show();
    fireEvent.click(radio('Ofrenda'));
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar transferencia' }));
    await screen.findByText(REFUSAL);

    expect({ tithe: radio('Diezmo').checked, offering: radio('Ofrenda').checked }).toEqual({ tithe: false, offering: true });
  });
});

describe('la transferencia del conteo sin conexión (issue 281)', () => {
  it('dice que no sabe si se guardó y conserva lo escrito', async () => {
    network.down = true;
    show();
    fireEvent.click(screen.getByRole('radio', { name: 'Ofrenda' }));
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '1000' } });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar transferencia' }));

    expect((await screen.findByRole('alert')).textContent).toBe('No sabemos si se guardó. Cuando vuelva la conexión, guárdelo otra vez sin cerrar este formulario: no quedará repetido. Si lo cerró o recargó la página, revise primero si ya aparece.');
    expect(screen.getByLabelText<HTMLInputElement>('Monto').value).toBe('1.000');
  });
});

describe('repetir la transferencia del conteo (issue 301)', () => {
  it('manda el mismo identificador mientras no haya respuesta', async () => {
    network.down = true;
    show();
    fireEvent.click(screen.getByRole('radio', { name: 'Ofrenda' }));
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '1000' } });

    for (const attempt of [1, 2]) {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar transferencia' }));
      await vi.waitFor(() => expect(network.ids).toHaveLength(attempt));
      await screen.findByRole('button', { name: 'Guardar transferencia' });
    }

    expect(network.ids).toEqual([expect.stringMatching(/^[0-9a-f-]{36}$/), network.ids[0]]);
  });
});

describe('la transferencia que ya había quedado (issue 301)', () => {
  it('lo dice y vuelve a pedir el conteo', async () => {
    network.earlier = true;
    const onSaved = vi.fn();
    show({ onSaved });
    fireEvent.click(screen.getByRole('radio', { name: 'Ofrenda' }));
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '1000' } });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar transferencia' }));

    await screen.findByRole('alert');
    expect(onSaved).toHaveBeenCalledTimes(1);
  });
});

describe('una sola reacción por guardado aceptado (issue 269)', () => {
  it('la transferencia del conteo avisa una vez por guardado, también con los mismos datos', async () => {
    network.accept = true;
    const onSaved = vi.fn();
    show({ onSaved });

    for (const attempt of [1, 2]) {
      fireEvent.click(screen.getByRole('radio', { name: 'Ofrenda' }));
      fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '1000' } });
      fireEvent.click(screen.getByRole('button', { name: 'Guardar transferencia' }));
      await vi.waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('Monto').value).toBe(''));
      await screen.findByRole('button', { name: 'Guardar transferencia' });
      expect(onSaved).toHaveBeenCalledTimes(attempt);
    }
  });
});
