import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AccountsView } from './accounts-view';

const offline = async () => {
  throw new TypeError('Failed to fetch');
};
const alert = async () => (await screen.findByRole('alert')).textContent;
const value = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value;
const type = (label: string, text: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: text } });

const CATALOG = {
  accounts: [
    { id: 'a-1', name: 'Banco inventado', kind: 'REGULAR' as const, active: true, balance: 100_000n },
    { id: 'a-2', name: 'Ahorro inventado', kind: 'REGULAR' as const, active: false, balance: 0n },
  ],
  total: 100_000n,
};

const renderView = () =>
  render(<AccountsView catalog={CATALOG} canWrite actions={{ create: offline, rename: offline, change: offline, load: offline }} />);

const row = (name: string) => within(screen.getByRole('listitem', { name }));

afterEach(cleanup);

describe('crear una cuenta sin conexión (issue 302)', () => {
  it('dice que no se creó y conserva el nombre', async () => {
    renderView();
    type('Nombre de la cuenta nueva', 'Cuenta escrita');
    fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }));

    expect(await alert()).toBe('No se creó la cuenta. Revise la conexión e intente de nuevo.');
    expect(value('Nombre de la cuenta nueva')).toBe('Cuenta escrita');
  });
});

describe('renombrar una cuenta sin conexión (issue 302)', () => {
  it('dice que no se guardó y conserva el nombre', async () => {
    renderView();
    fireEvent.click(row('Banco inventado').getByRole('button', { name: 'Renombrar' }));
    type('Nuevo nombre', 'Nombre escrito');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await alert()).toBe('No se guardó. Revise la conexión e intente de nuevo.');
    expect(value('Nuevo nombre')).toBe('Nombre escrito');
  });
});

describe('desactivar una cuenta sin conexión (issue 302)', () => {
  it('avisa sin mandar a trasladar y deja la lista', async () => {
    renderView();
    fireEvent.click(row('Banco inventado').getByRole('button', { name: 'Desactivar' }));

    expect(await alert()).toBe('No se guardó. Revise la conexión e intente de nuevo.');
    expect(row('Banco inventado').queryByRole('link', { name: 'Trasladar entre cuentas' })).toBeNull();
  });
});

describe('reactivar una cuenta sin conexión (issue 302)', () => {
  it('dice que no se guardó y deja la cuenta', async () => {
    renderView();
    fireEvent.click(row('Ahorro inventado').getByRole('button', { name: 'Reactivar' }));

    expect(await alert()).toBe('No se guardó. Revise la conexión e intente de nuevo.');
    expect(row('Ahorro inventado').getByRole('button', { name: 'Reactivar' })).toBeTruthy();
  });
});
