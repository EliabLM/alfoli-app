import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LineItemsView } from './line-items-view';

const offline = async () => {
  throw new TypeError('Failed to fetch');
};
const alert = async () => (await screen.findByRole('alert')).textContent;
const value = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value;
const type = (label: string, text: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

const ITEM = {
  id: 'r-1',
  name: 'Aseo inventado',
  active: true,
  kind: 'REGULAR' as const,
  protected: false,
  type: 'PAYMENT' as const,
  ministryId: 'm-1',
  toFundId: null,
};
const MINISTRY = { id: 'm-1', name: 'Administración', kind: 'ADMINISTRATION' as const, active: true, protected: true };

const renderView = () =>
  render(
    <LineItemsView items={[ITEM]} funds={[]} ministries={[MINISTRY]} canWrite actions={{ create: offline, update: offline, change: offline }} />,
  );

const row = () => within(screen.getByRole('listitem', { name: 'Aseo inventado' }));

beforeEach(() => {
  window.confirm = () => true;
});
afterEach(cleanup);

describe('crear un rubro sin conexión (issue 302)', () => {
  it('dice que no se creó y conserva el nombre', async () => {
    renderView();
    press('Crear rubro');
    type('Nombre', 'Rubro escrito');
    press('Guardar');

    expect(await alert()).toBe('No se creó el rubro. Revise la conexión e intente de nuevo.');
    expect(value('Nombre')).toBe('Rubro escrito');
  });
});

describe('editar un rubro sin conexión (issue 302)', () => {
  it('dice que no se guardó y conserva el nombre', async () => {
    renderView();
    fireEvent.click(row().getByRole('button', { name: 'Editar' }));
    type('Nombre', 'Nombre escrito');
    press('Guardar');

    expect(await alert()).toBe('No se guardó. Revise la conexión e intente de nuevo.');
    expect(value('Nombre')).toBe('Nombre escrito');
  });
});

describe('desactivar un rubro sin conexión (issue 302)', () => {
  it('dice que no se guardó', async () => {
    renderView();
    fireEvent.click(row().getByRole('button', { name: 'Desactivar' }));

    expect(await alert()).toBe('No se guardó. Revise la conexión e intente de nuevo.');
  });
});

describe('borrar un rubro sin conexión (issue 302)', () => {
  it('dice que no se borró', async () => {
    renderView();
    fireEvent.click(row().getByRole('button', { name: 'Borrar' }));

    expect(await alert()).toBe('No se borró. Revise la conexión e intente de nuevo.');
  });
});
