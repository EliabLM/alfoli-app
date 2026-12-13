import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MembersView } from './members-view';
import { bookOf, summary } from './test-book';

vi.mock('next/navigation', async (actual) => ({
  ...(await actual()),
  usePathname: () => '/miembros',
  useSearchParams: () => new URLSearchParams(),
}));

const offline = async () => {
  throw new TypeError('Failed to fetch');
};
const alert = async () => (await screen.findByRole('alert')).textContent;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

const renderView = () =>
  render(
    <MembersView
      churchName="Iglesia de Prueba"
      initial={bookOf([summary('Persona Inventada'), summary('Familia Inventada', { active: false })])}
      canWrite
      actions={{ create: offline, update: offline, change: offline, load: offline, page: offline }}
    />,
  );

const name = () => screen.getByRole<HTMLInputElement>('textbox');
const edit = (name: string) => fireEvent.click(screen.getAllByRole('button', { name: `Editar ${name}` })[0]);

afterEach(cleanup);

describe('agregar un miembro sin conexión (issue 302)', () => {
  it('dice que no se creó y conserva el nombre', async () => {
    renderView();
    fireEvent.click(screen.getAllByRole('button', { name: 'Agregar miembro' })[0]);
    fireEvent.change(name(), { target: { value: 'Nombre Escrito' } });
    fireEvent.click(screen.getByRole('dialog').querySelector('button[type="submit"]')!);

    expect(await alert()).toBe('No se creó el miembro. Revise la conexión e intente de nuevo.');
    expect(name().value).toBe('Nombre Escrito');
  });
});

describe('editar un miembro sin conexión (issue 302)', () => {
  it('dice que no se guardó y conserva el nombre', async () => {
    renderView();
    edit('Persona Inventada');
    fireEvent.change(name(), { target: { value: 'Nombre Escrito' } });
    press('Guardar cambios');

    expect(await alert()).toBe('No se guardó. Revise la conexión e intente de nuevo.');
    expect(name().value).toBe('Nombre Escrito');
  });
});

describe('desactivar un miembro sin conexión (issue 302)', () => {
  it('dice que no se guardó y deja la pregunta', async () => {
    renderView();
    edit('Persona Inventada');
    press('Desactivar miembro');
    press('Desactivar');

    expect(await alert()).toBe('No se guardó. Revise la conexión e intente de nuevo.');
    expect(screen.getByRole('alertdialog')).toBeTruthy();
  });
});

describe('activar un miembro sin conexión (issue 302)', () => {
  it('dice que no se guardó y deja el formulario', async () => {
    renderView();
    edit('Familia Inventada');
    press('Volver a activar');

    expect(await alert()).toBe('No se guardó. Revise la conexión e intente de nuevo.');
    expect(screen.getByRole('dialog', { name: 'Editar miembro' })).toBeTruthy();
  });
});
