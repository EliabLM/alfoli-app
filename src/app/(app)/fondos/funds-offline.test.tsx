import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { FundsOverview } from '@/domain/fund-ledger';
import { FundsView } from './funds-view';

const offline = async () => {
  throw new TypeError('Failed to fetch');
};
const alert = async () => (await screen.findByRole('alert')).textContent;
const value = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value;
const type = (label: string, text: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: text } });

const OVERVIEW: FundsOverview = {
  funds: [{ id: 'f-1', name: 'Misiones inventadas', kind: 'REGULAR', balance: 0n, last: 'Sin movimientos todavía' }],
  inactive: [{ id: 'f-2', name: 'Retiro inventado', balance: 0n, deactivatedOn: '2026-11-02' }],
  total: 0n,
};

const renderView = () =>
  render(<FundsView overview={OVERVIEW} canWrite actions={{ create: offline, rename: offline, change: offline, load: offline }} />);

const card = () => within(screen.getByRole('listitem', { name: 'Misiones inventadas' }));

afterEach(cleanup);

describe('crear un fondo sin conexión (issue 302)', () => {
  it('dice que no se creó y conserva el nombre', async () => {
    renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Crear fondo' }));
    type('Nombre', 'Fondo escrito');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Crear fondo' }));

    expect(await alert()).toBe('No se creó el fondo. Revise la conexión e intente de nuevo.');
    expect(value('Nombre')).toBe('Fondo escrito');
  });
});

describe('renombrar un fondo sin conexión (issue 302)', () => {
  it('dice que no se guardó y conserva el nombre', async () => {
    renderView();
    fireEvent.click(card().getByRole('button', { name: 'Renombrar' }));
    type('Nuevo nombre', 'Nombre escrito');
    fireEvent.click(card().getByRole('button', { name: 'Guardar' }));

    expect(await alert()).toBe('No se guardó. Revise la conexión e intente de nuevo.');
    expect(value('Nuevo nombre')).toBe('Nombre escrito');
  });
});

describe('desactivar un fondo sin conexión (issue 302)', () => {
  it('avisa en la misma pregunta y deja la lista', async () => {
    renderView();
    fireEvent.click(card().getByRole('button', { name: 'Desactivar' }));
    fireEvent.click(card().getByRole('button', { name: 'Desactivar' }));

    expect(await alert()).toBe('No se guardó. Revise la conexión e intente de nuevo.');
    expect(card().getByRole('button', { name: 'Desactivar' })).toBeTruthy();
  });
});

describe('reactivar un fondo sin conexión (issue 302)', () => {
  it('dice que no se guardó y deja el fondo', async () => {
    renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Desactivados (1)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reactivar' }));

    expect(await alert()).toBe('No se guardó. Revise la conexión e intente de nuevo.');
    expect(screen.getByRole('listitem', { name: 'Retiro inventado' })).toBeTruthy();
  });
});
