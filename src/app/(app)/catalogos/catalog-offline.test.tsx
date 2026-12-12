import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CatalogItemRow, NewItemForm } from './catalog-forms';

const offline = async () => {
  throw new TypeError('Failed to fetch');
};
const alert = async () => (await screen.findByRole('alert')).textContent;
const value = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value;
const type = (label: string, text: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

const ITEM = { id: 'm-1', name: 'Grupo inventado', kind: 'REGULAR' as const, active: true, protected: false };

const renderRow = () => render(<CatalogItemRow noun="ministerio" item={ITEM} canWrite actions={{ rename: offline, change: offline }} />);

beforeEach(() => {
  window.confirm = () => true;
});
afterEach(cleanup);

describe('crear un ministerio sin conexión (issue 302)', () => {
  it('dice que no se creó y conserva el nombre', async () => {
    render(<NewItemForm noun="ministerio" action={offline} />);
    type('Nombre del ministerio nuevo', 'Ministerio escrito');
    press('Crear ministerio');

    expect(await alert()).toBe('No se creó el ministerio. Revise la conexión e intente de nuevo.');
    expect(value('Nombre del ministerio nuevo')).toBe('Ministerio escrito');
  });
});

describe('renombrar un ministerio sin conexión (issue 302)', () => {
  it('dice que no se guardó y conserva el nombre', async () => {
    renderRow();
    press('Renombrar');
    type('Nuevo nombre', 'Nombre escrito');
    press('Guardar');

    expect(await alert()).toBe('No se guardó. Revise la conexión e intente de nuevo.');
    expect(value('Nuevo nombre')).toBe('Nombre escrito');
  });
});

describe('desactivar un ministerio sin conexión (issue 302)', () => {
  it('dice que no se guardó', async () => {
    renderRow();
    press('Desactivar');

    expect(await alert()).toBe('No se guardó. Revise la conexión e intente de nuevo.');
  });
});

describe('borrar un ministerio sin conexión (issue 302)', () => {
  it('dice que no se borró', async () => {
    renderRow();
    press('Borrar');

    expect(await alert()).toBe('No se borró. Revise la conexión e intente de nuevo.');
  });
});
