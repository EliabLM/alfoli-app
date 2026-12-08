import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Member } from '@/domain/members';
import { MemberPicker } from './entry-form';

// The form of the same module calls server actions, which a component test cannot load.
vi.mock('./actions', () => ({}));
vi.mock('../miembros/actions', () => ({}));

afterEach(cleanup);

const member = (id: string, name: string): Member => ({ id, name, type: 'PERSON', active: true });
const MEMBERS = [member('1', 'Ana Prueba'), member('2', 'Beto Prueba'), member('3', 'Carla Prueba')];

/** The picker as a form uses it: the chosen member and the mark live outside. */
function Picker({ onPick, onAnonymous = () => {} }: { onPick: (member: Member | null) => void; onAnonymous?: (value: boolean) => void }) {
  const [chosen, setChosen] = useState<Member | null>(null);
  const [anonymous, setAnonymous] = useState(false);
  return (
    <MemberPicker
      members={MEMBERS}
      member={chosen}
      anonymous={anonymous}
      onAnonymous={(next) => {
        setAnonymous(next);
        onAnonymous(next);
      }}
      onPick={(next) => {
        setChosen(next);
        onPick(next);
      }}
    />
  );
}

function open() {
  const onPick = vi.fn();
  const onAnonymous = vi.fn();
  render(<Picker onPick={onPick} onAnonymous={onAnonymous} />);
  const search = () => screen.getByRole<HTMLInputElement>('combobox', { name: 'Miembro que diezma' });
  const type = (text: string) => fireEvent.change(search(), { target: { value: text } });
  /** False when the picker keeps the key for itself, so the form does not submit and the text is not cleared. */
  const press = (key: string) => fireEvent.keyDown(search(), { key });
  /** The option a screen reader announces: the one the search points at. */
  const marked = () => {
    const id = search().getAttribute('aria-activedescendant');
    return id ? document.getElementById(id) : null;
  };
  const box = () => screen.getByRole<HTMLInputElement>('checkbox', { name: 'Anónimo' });
  return { onPick, onAnonymous, search, type, press, marked, box };
}

describe('MemberPicker', () => {
  it('writes its help in the grey of help of the Design, as the other fields do', () => {
    render(<MemberPicker members={[]} member={null} onPick={vi.fn()} anonymous={false} onAnonymous={vi.fn()} />);

    const search = screen.getByPlaceholderText('Escriba el nombre o el apellido');
    expect(search.className.split(' ')).toContain('placeholder:text-muted-foreground');
  });

  it('offers the matches as the options of a list the search controls', () => {
    const { search, type } = open();
    type('prueba');

    const list = screen.getByRole('listbox', { name: 'Coincidencias' });
    expect(search().getAttribute('aria-controls')).toBe(list.id);
    expect(search().getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Diezmo anónimo· sin miembro',
      'Ana Prueba· persona',
      'Beto Prueba· persona',
      'Carla Prueba· persona',
    ]);
  });

  it('marks the first match while typing, and the arrows walk the matches', () => {
    const { type, press, marked } = open();
    type('prueba');
    expect(marked()?.textContent).toContain('Ana');
    expect(marked()?.getAttribute('aria-selected')).toBe('true');

    press('ArrowDown');
    expect(marked()?.textContent).toContain('Beto');
    expect(screen.getAllByRole('option', { selected: true })).toHaveLength(1);

    press('ArrowUp');
    press('ArrowUp');
    expect(marked()?.textContent).toContain('Diezmo anónimo');
    press('ArrowUp');
    expect(marked()?.textContent).toContain('Carla');
    press('ArrowDown');
    expect(marked()?.textContent).toContain('Diezmo anónimo');
  });

  it('chooses the marked match with Enter', () => {
    const { onPick, type, press } = open();
    type('prueba');
    press('ArrowDown');

    expect(press('Enter')).toBe(false);
    expect(onPick).toHaveBeenCalledWith(MEMBERS[1]);
  });

  it('before typing marks «Diezmo anónimo», the first option, and Enter marks it without saving', () => {
    const { onPick, onAnonymous, press, marked, box } = open();
    expect(marked()?.textContent).toContain('Diezmo anónimo');

    expect(press('Enter')).toBe(false);

    expect(onAnonymous).toHaveBeenCalledWith(true);
    expect(onPick).not.toHaveBeenCalled();
    expect(box().checked).toBe(true);
  });

  it('closes the list with Escape and keeps what was typed; an arrow brings it back', () => {
    const { onPick, search, type, press, marked } = open();
    type('prueba');

    expect(press('Escape')).toBe(false);
    expect(search().value).toBe('prueba');
    expect(search().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(marked()).toBeNull();
    press('Enter');
    expect(onPick).not.toHaveBeenCalled();

    press('ArrowDown');
    expect(search().getAttribute('aria-expanded')).toBe('true');
    expect(marked()?.textContent).toContain('Ana');
  });

  it('after changing the member, the search comes back empty and with the cursor', () => {
    const { search, type, press } = open();
    type('beto');
    press('Enter');

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar miembro' }));

    expect(search().value).toBe('');
    expect(document.activeElement).toBe(search());
  });
});

describe('the anonymous tithe in the search (spec 113, story 27)', () => {
  it('«Anónimo» takes the place of the search, and unmarking brings it back with the cursor', () => {
    const { search, box } = open();

    fireEvent.click(box());

    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByText('Sin miembro. Cuenta en los diezmos y en el diezmo de diezmos.')).toBeTruthy();

    fireEvent.click(box());

    expect(search().value).toBe('');
    expect(document.activeElement).toBe(search());
  });

  it('typing a deactivated member marks nothing, so Enter does not make the tithe anonymous', () => {
    cleanup();
    const onAnonymous = vi.fn();
    render(
      <MemberPicker members={[{ ...member('9', 'Montoya Ruiz'), active: false }]} member={null} onPick={vi.fn()} anonymous={false} onAnonymous={onAnonymous} />,
    );
    const search = screen.getByRole('combobox');
    fireEvent.change(search, { target: { value: 'montoya' } });

    expect(search.getAttribute('aria-activedescendant')).toBeNull();
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(onAnonymous).not.toHaveBeenCalled();
  });
});
