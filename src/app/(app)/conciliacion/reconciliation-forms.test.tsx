import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openOpeningBalancesAction, openReconciliationAction } from './actions';
import { CloseReconciliationForm, OpenReconciliationForm } from './reconciliation-forms';

const sent = vi.hoisted(() => [] as FormDataEntryValue[][]);

const network = vi.hoisted(() => ({ down: false }));

vi.mock('./actions', () => ({
  openReconciliationAction: vi.fn(),
  openOpeningBalancesAction: vi.fn(),
  closeReconciliationAction: async (_state: unknown, form: FormData) => {
    sent.push(form.getAll('attendeeIds'));
    if (network.down) throw new TypeError('Failed to fetch');
    return { error: `Rechazo ${sent.length}`, done: 0 };
  },
}));

afterEach(cleanup);
afterEach(() => {
  network.down = false;
});

describe('who was present at a refused close (#152)', () => {
  it('is sent again when closing without touching anything', async () => {
    render(
      <CloseReconciliationForm
        reconciliationId="r1"
        people={[
          { userId: 'u1', name: 'Rosa Prueba', role: 'TREASURER' },
          { userId: 'u2', name: 'Elena Ejemplo', role: 'PASTOR' },
        ]}
        pendingCount={1}
        differences={[]}
      />,
    );
    const box = (name: RegExp) => screen.getByRole<HTMLInputElement>('checkbox', { name });
    fireEvent.click(box(/Elena/));
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar conciliación' }));
    const close = () => fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));

    close();
    await screen.findByText('Rechazo 1');
    expect([box(/Rosa/).checked, box(/Elena/).checked]).toEqual([false, true]);

    close();
    await screen.findByText('Rechazo 2');
    expect(sent[1]).toEqual(['u2']);
  });
});

describe('the last change of the distribution at closing (issue 165)', () => {
  const people = [{ userId: 'u1', name: 'Rosa Prueba', role: 'TREASURER' as const }];
  const closeWith = (beforeClose: () => Promise<boolean>) => {
    render(<CloseReconciliationForm reconciliationId="r1" people={people} pendingCount={0} differences={[]} beforeClose={beforeClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar conciliación' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  };

  it('is saved before the close is sent', async () => {
    let saved!: (ok: boolean) => void;
    const beforeClose = vi.fn(() => new Promise<boolean>((resolve) => (saved = resolve)));
    const before = sent.length;
    closeWith(beforeClose);

    await waitFor(() => expect(beforeClose).toHaveBeenCalledTimes(1));
    expect(sent).toHaveLength(before);
    saved(true);
    await screen.findByText(`Rechazo ${before + 1}`);
  });

  it('does not close when it could not be saved, and says so', async () => {
    const before = sent.length;
    closeWith(async () => false);

    await screen.findByText('No pudimos guardar el último cambio del reparto. Revise la conexión a internet y cierre otra vez.');
    expect(sent).toHaveLength(before);
  });
});

describe('abrir sin conexión (issue 281)', () => {
  it.each([
    ['meeting', 'Abrir conciliación', openReconciliationAction],
    ['opening', 'Cargar saldos iniciales', openOpeningBalancesAction],
  ] as const)('%s dice que no se abrió y deja el botón', async (kind, label, action) => {
    vi.mocked(action).mockRejectedValue(new TypeError('Failed to fetch'));
    render(<OpenReconciliationForm kind={kind} />);

    fireEvent.click(screen.getByRole('button', { name: label }));

    expect((await screen.findByRole('alert')).textContent).toBe('No se abrió. Revise la conexión e intente de nuevo.');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: label }).disabled).toBe(false);
  });
});

describe('cerrar sin conexión (issue 281)', () => {
  it('no afirma que no se cerró, pide recargar y conserva los presentes', async () => {
    network.down = true;
    render(
      <CloseReconciliationForm reconciliationId="r1" people={[{ userId: 'u1', name: 'Rosa Prueba', role: 'TREASURER' }]} pendingCount={0} differences={[]} />,
    );
    const present = screen.getByRole<HTMLInputElement>('checkbox', { name: /Rosa/ });
    fireEvent.click(present);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar conciliación' }));

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'No sabemos si la conciliación se cerró. Cuando vuelva la conexión, recargue la página para comprobarlo.',
    );
    expect(present.checked).toBe(true);
  });
});
