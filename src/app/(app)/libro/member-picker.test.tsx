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

/** The picker as a form uses it: the chosen member lives outside. */
function Picker({ onPick }: { onPick: (member: Member | null) => void }) {
  const [chosen, setChosen] = useState<Member | null>(null);
  return (
    <MemberPicker
      members={MEMBERS}
      member={chosen}
      onPick={(next) => {
        setChosen(next);
        onPick(next);
      }}
    />
  );
}

function open() {
  const onPick = vi.fn();
  render(<Picker onPick={onPick} />);
  const search = () => screen.getByRole<HTMLInputElement>('combobox', { name: 'Miembro que diezma' });
  const type = (text: string) => fireEvent.change(search(), { target: { value: text } });
  /** False when the picker keeps the key for itself, so the form does not submit and the text is not cleared. */
  const press = (key: string) => fireEvent.keyDown(search(), { key });
  /** The option a screen reader announces: the one the search points at. */
  const marked = () => {
    const id = search().getAttribute('aria-activedescendant');
    return id ? document.getElementById(id) : null;
  };
  return { onPick, search, type, press, marked };
}

describe('MemberPicker', () => {
  it('writes its help in the grey of help of the Design, as the other fields do', () => {
    render(<MemberPicker members={[]} member={null} onPick={vi.fn()} />);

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
    expect(marked()?.textContent).toContain('Carla');
    press('ArrowDown');
    expect(marked()?.textContent).toContain('Ana');
  });

  it('chooses the marked match with Enter', () => {
    const { onPick, type, press } = open();
    type('prueba');
    press('ArrowDown');

    expect(press('Enter')).toBe(false);
    expect(onPick).toHaveBeenCalledWith(MEMBERS[1]);
  });

  it('marks nobody before typing, so Enter alone chooses nobody and does not save', () => {
    const { onPick, press, marked } = open();
    expect(marked()).toBeNull();

    expect(press('Enter')).toBe(false);
    expect(onPick).not.toHaveBeenCalled();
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
