import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MembersView } from './members-view';

const actions = { create: vi.fn(), update: vi.fn(), change: vi.fn(), load: vi.fn() };

/** Invented data: never a real member of the pilot church. */
function renderMember(name: string) {
  const member = { id: 'm-1', name, type: 'PERSON' as const, active: true, titheCount: 0, lastTitheOn: null };
  render(<MembersView churchName="Iglesia de Prueba" members={[member]} canWrite={false} actions={actions} />);
}

/** The circles of the member: one in the phone list and one in the laptop table. */
const circles = (name: string) =>
  screen.getAllByText(name).map((label) => label.closest('li, tr')?.querySelector('[aria-hidden="true"]')?.textContent);

afterEach(cleanup);

describe('Miembros: the circle of a member (#102)', () => {
  it('shows only letters for a name with signs', () => {
    renderMember('Ana (hija) Prueba');
    expect(circles('Ana (hija) Prueba')).toEqual(['AH', 'AH']);
  });
});

describe('Miembros: the type after a refused save (#141)', () => {
  const REFUSAL = 'El nombre puede tener hasta 80 caracteres.';
  const refuse = async () => ({ error: REFUSAL, done: 0 });
  const refusing = { ...actions, create: refuse, update: refuse };
  const member = { id: 'm-1', name: 'Ana Prueba', type: 'PERSON' as const, active: true, titheCount: 0, lastTitheOn: null };

  /** Chooses «Familia», saves and waits for the refusal: the radios as the browser has them. */
  async function saveAsFamily(title: string, save: string) {
    const form = screen.getByRole('dialog', { name: title });
    const radio = (name: string) => within(form).getByRole<HTMLInputElement>('radio', { name });
    fireEvent.change(within(form).getByRole('textbox'), { target: { value: 'Prueba Largo' } });
    fireEvent.click(radio('Familia'));
    fireEvent.click(within(form).getByRole('button', { name: save }));
    await within(form).findByText(REFUSAL);
    return { person: radio('Persona').checked, family: radio('Familia').checked };
  }

  const renderView = () => render(<MembersView churchName="Iglesia de Prueba" members={[member]} canWrite actions={refusing} />);

  it('keeps the chosen type when creating', async () => {
    renderView();
    fireEvent.click(screen.getAllByRole('button', { name: 'Agregar miembro' })[0]);
    expect(await saveAsFamily('Agregar miembro', 'Agregar miembro')).toEqual({ person: false, family: true });
  });

  it('keeps the chosen type when editing', async () => {
    renderView();
    fireEvent.click(screen.getAllByRole('button', { name: 'Editar Ana Prueba' })[0]);
    expect(await saveAsFamily('Editar miembro', 'Guardar cambios')).toEqual({ person: false, family: true });
  });
});

describe('Miembros: the authorization template (issue 182)', () => {
  const template = () => screen.queryAllByRole('link', { name: 'Descargar plantilla de autorización' });

  it('the treasurer downloads it here, where members are added, even before the first one', () => {
    render(<MembersView churchName="Iglesia de Prueba" members={[]} canWrite actions={actions} />);

    expect(template().map((link) => link.getAttribute('href'))).toEqual(['/privacidad/plantilla']);
  });

  it('the pastor does not', () => {
    renderMember('Ana Prueba');

    expect(template()).toEqual([]);
  });
});
