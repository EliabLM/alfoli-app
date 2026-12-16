import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState, type FormEvent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Member } from '@/domain/members';
import type { FormState } from '../form-state';
import { MemberPicker } from './entry-form';

const actions = vi.hoisted(() => ({
  createMemberAction: vi.fn<(state: FormState, form: FormData) => Promise<FormState>>(),
  loadMembersAction: vi.fn<() => Promise<Member[]>>(),
}));
vi.mock('../miembros/actions', () => actions);
vi.mock('./actions', () => ({}));

const member = (id: string, name: string, extra?: Partial<Member>): Member => ({ id, name, type: 'PERSON', active: true, ...extra });
const MEMBERS = [member('1', 'Ana Prueba'), member('2', 'Galvis Mora', { type: 'FAMILY' }), member('3', 'Montoya Ruiz', { active: false })];

beforeEach(() => {
  actions.createMemberAction.mockReset().mockResolvedValue({ error: null, done: 1, savedId: '9' });
  actions.loadMembersAction.mockReset().mockResolvedValue(MEMBERS);
});
afterEach(cleanup);

function open() {
  const onPick = vi.fn();
  const onSubmit = vi.fn((event: FormEvent) => event.preventDefault());
  function Register() {
    const [chosen, setChosen] = useState<Member | null>(null);
    return (
      <form onSubmit={onSubmit}>
        <MemberPicker
          members={MEMBERS}
          member={chosen}
          anonymous={false}
          onAnonymous={vi.fn()}
          onPick={(next) => {
            setChosen(next);
            onPick(next);
          }}
        />
      </form>
    );
  }
  render(<Register />);
  const search = () => screen.getByRole<HTMLInputElement>('combobox', { name: 'Miembro que diezma' });
  const type = (text: string) => fireEvent.change(search(), { target: { value: text } });
  const press = (key: string) => fireEvent.keyDown(search(), { key });
  const create = () => screen.queryByRole('option', { name: /^Crear / });
  const dialog = () => screen.getByRole('dialog', { name: 'Nuevo miembro' });
  const name = () => within(dialog()).getByLabelText<HTMLInputElement>('Nombre como va en el libro');
  const openDialog = (text: string) => {
    type(text);
    press('Enter');
    return dialog();
  };
  const save = () => fireEvent.click(within(dialog()).getByRole('button', { name: 'Crear miembro' }));
  return { onPick, onSubmit, search, type, press, create, dialog, name, openDialog, save };
}

const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

describe('Crear «…» in the member search', () => {
  it('is offered only when what was typed matches no member', () => {
    const { type, create } = open();
    expect(create()).toBeNull();

    type('  Ríos   Patiño ');
    expect(create()?.textContent).toBe('Crear «Ríos Patiño»');

    for (const text of ['an', 'montoya', 'ana prueba', '   ']) {
      type(text);
      expect(create()).toBeNull();
    }
  });

  it('is marked while typing and opens with Enter a dialog with the name typed, a person by default', () => {
    const { onPick, search, type, press, create, dialog, name } = open();
    type(' Ríos  Patiño');
    expect(search().getAttribute('aria-activedescendant')).toBe(create()?.id);

    press('Enter');

    expect(name().value).toBe('Ríos Patiño');
    expect(within(dialog()).getByRole<HTMLInputElement>('radio', { name: 'Persona' }).checked).toBe(true);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('opens the dialog with a touch too', () => {
    const { type, create, name } = open();
    type('Ríos Patiño');
    fireEvent.click(create()!);
    expect(name().value).toBe('Ríos Patiño');
  });
});

describe('the dialog of a new member', () => {
  it.each(['Cancelar', 'Cancelar y volver al buscador'])('%s goes back to the search with what was typed', async (button) => {
    const { search, openDialog, dialog } = open();
    openDialog('Ríos Patiño');

    fireEvent.click(within(dialog()).getByRole('button', { name: button }));

    await closed();
    expect(search().value).toBe('Ríos Patiño');
    await waitFor(() => expect(document.activeElement).toBe(search()));
    expect(actions.createMemberAction).not.toHaveBeenCalled();
  });

  it('opens again with an Enter pressed the moment the cursor is back in the search (issue 199)', async () => {
    const { search, openDialog, dialog, name } = open();
    const input = search();
    openDialog('Ríos Patiño');
    let pressed = false;
    input.addEventListener(
      'focus',
      () =>
        queueMicrotask(() => {
          pressed = true;
          fireEvent.keyDown(input, { key: 'Enter' });
        }),
      { once: true },
    );

    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(pressed).toBe(true));
    expect(name().value).toBe('Ríos Patiño');
  });

  it('creates the member with the action of Miembros and leaves it chosen', async () => {
    const { onPick, onSubmit, openDialog, dialog, save } = open();
    openDialog('Ríos Patiño');
    fireEvent.click(within(dialog()).getByRole('radio', { name: 'Familia' }));

    save();

    await closed();
    const [, form] = actions.createMemberAction.mock.calls[0];
    expect([form.get('name'), form.get('type')]).toEqual(['Ríos Patiño', 'FAMILY']);
    await waitFor(() => expect(onPick).toHaveBeenCalledWith({ id: '9', name: 'Ríos Patiño', type: 'FAMILY', active: true }));
    expect((await screen.findByRole('status')).textContent).toBe('Miembro creado y elegido.');
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar miembro' }));
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'rios' } });
    expect(screen.getByRole('option', { name: /Ríos Patiño/ }).textContent).toContain('familia');
  });

  it('creates a company, leaves it chosen and names its type in the search', async () => {
    const { onPick, openDialog, dialog, save } = open();
    openDialog('Ferretería El Tornillo');
    fireEvent.click(within(dialog()).getByRole('radio', { name: 'Empresa' }));

    save();

    await closed();
    const [, form] = actions.createMemberAction.mock.calls[0];
    expect([form.get('name'), form.get('type')]).toEqual(['Ferretería El Tornillo', 'COMPANY']);
    await waitFor(() => expect(onPick).toHaveBeenCalledWith({ id: '9', name: 'Ferretería El Tornillo', type: 'COMPANY', active: true }));

    fireEvent.click(await screen.findByRole('button', { name: 'Cambiar miembro' }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'tornillo' } });
    expect(screen.getByRole('option', { name: /Ferretería El Tornillo/ }).textContent).toBe('Ferretería El Tornillo· empresa');
  });

  it('names the company in its help, with an example', () => {
    const { openDialog, dialog } = open();
    openDialog('Ríos Patiño');
    expect(within(dialog()).getByText('Si es familia, solo los apellidos. Si es empresa, su nombre, como «Ferretería El Tornillo». Solo letras, espacios, guion y apóstrofo.')).toBeTruthy();
  });

  it('says which characters the name takes, according to the type chosen', () => {
    const { openDialog, dialog } = open();
    openDialog('Ríos Patiño');
    const help = () => within(dialog()).getByLabelText('Nombre como va en el libro').getAttribute('aria-describedby');
    const text = () => document.getElementById(help()!)!.textContent;

    fireEvent.click(within(dialog()).getByRole('radio', { name: 'Empresa' }));
    expect(text()).toBe('El nombre de la empresa, como «Ferretería El Tornillo S.A.S.». Puede llevar letras, números, espacios, punto, «&», guion y apóstrofo.');

    fireEvent.click(within(dialog()).getByRole('radio', { name: 'Familia' }));
    expect(text()).toBe('Si es familia, solo los apellidos. Si es empresa, su nombre, como «Ferretería El Tornillo». Solo letras, espacios, guion y apóstrofo.');
  });

  it('does not create the name of an active member, and offers to choose it', async () => {
    const { onPick, openDialog, dialog, name, save } = open();
    openDialog('Ríos Patiño');
    fireEvent.change(name(), { target: { value: 'galvis  MORA' } });

    save();

    const alert = within(dialog()).getByRole('alert');
    expect(alert.textContent).toContain('Ya hay un miembro con ese nombre: Galvis Mora · familia. No se crea otro para no partir sus diezmos.');
    expect(within(dialog()).getByRole<HTMLButtonElement>('button', { name: 'Crear miembro' }).disabled).toBe(true);
    fireEvent.click(within(alert).getByRole('button', { name: 'Elegir a Galvis Mora' }));

    await closed();
    await waitFor(() => expect(onPick).toHaveBeenCalledWith(MEMBERS[1]));
    expect(actions.createMemberAction).not.toHaveBeenCalled();
  });

  it('does not create the name of a deactivated member, and says where to activate it', () => {
    const { openDialog, dialog, name, save } = open();
    openDialog('Ríos Patiño');
    fireEvent.change(name(), { target: { value: 'Montoya Ruiz' } });

    save();

    const alert = within(dialog()).getByRole('alert');
    expect(alert.textContent).toBe('«Montoya Ruiz» está desactivado. No se crea otro. Se activa en Miembros.');
    expect(within(alert).getByRole('link', { name: 'Miembros' }).getAttribute('href')).toBe('/miembros');
    expect(actions.createMemberAction).not.toHaveBeenCalled();

    fireEvent.change(name(), { target: { value: 'Montoya Ríos' } });
    expect(within(dialog()).queryByRole('alert')).toBeNull();
  });

  it('offers to choose a member that another device created meanwhile', async () => {
    const other = member('7', 'Ríos Patiño');
    actions.createMemberAction.mockResolvedValue({ error: 'Ya hay un miembro con ese nombre.', done: 0 });
    actions.loadMembersAction.mockResolvedValue([...MEMBERS, other]);
    const { openDialog, dialog, save } = open();
    openDialog('Ríos Patiño');

    save();

    expect(await within(dialog()).findByRole('button', { name: 'Elegir a Ríos Patiño' })).toBeTruthy();
  });

  it('shows the rule the name breaks', async () => {
    actions.createMemberAction.mockResolvedValue({ error: 'El nombre no puede llevar números.', done: 0 });
    const { openDialog, dialog, name, save } = open();
    openDialog('Ríos 2');

    save();

    expect((await within(dialog()).findByRole('alert')).textContent).toBe('El nombre no puede llevar números.');
    expect(name().getAttribute('aria-invalid')).toBe('true');
    expect(name().value).toBe('Ríos 2');
  });

  it('says it was not created when there is no connection', async () => {
    actions.createMemberAction.mockRejectedValue(new TypeError('Failed to fetch'));
    const { onPick, openDialog, dialog, save } = open();
    openDialog('Ríos Patiño');

    save();

    expect((await within(dialog()).findByRole('alert')).textContent).toBe(
      'No se creó el miembro. Revise la conexión e intente de nuevo.',
    );
    expect(onPick).not.toHaveBeenCalled();
  });
});
