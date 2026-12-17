import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Member } from '@/domain/members';
import { MemberPicker } from './entry-form';

vi.mock('./actions', () => ({}));
vi.mock('../miembros/actions', () => ({}));

afterEach(cleanup);

const member = (id: string, name: string): Member => ({ id, name, type: 'PERSON', active: true });
const MEMBERS = [member('1', 'Ana Prueba'), member('2', 'Beto Prueba'), member('3', 'Carla Prueba')];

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
  const press = (key: string) => fireEvent.keyDown(search(), { key });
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

describe('MemberPicker of an offering (issue 360)', () => {
  function offeringPicker(onPick = vi.fn()) {
    function Offering() {
      const [chosen, setChosen] = useState<Member | null>(null);
      return (
        <MemberPicker
          kind="OFFERING"
          members={MEMBERS}
          member={chosen}
          anonymous={false}
          onAnonymous={vi.fn()}
          onPick={(next) => {
            setChosen(next);
            onPick(next);
          }}
        />
      );
    }
    render(<Offering />);
    return screen.getByRole<HTMLInputElement>('combobox', { name: '¿De quién? (opcional)' });
  }

  it('asks «¿De quién? (opcional)» and offers no anonymous mark, which is only of a tithe', () => {
    offeringPicker();

    expect(screen.queryByRole('checkbox', { name: 'Anónimo' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Miembro que diezma' })).toBeNull();
    expect(screen.queryByRole('option', { name: /Diezmo anónimo/ })).toBeNull();
  });

  it('starts empty, with no member chosen and no list open until something is typed', () => {
    const search = offeringPicker();

    expect(search.value).toBe('');
    expect(document.querySelector<HTMLInputElement>('input[name="memberId"]')?.value).toBe('');
    expect(document.querySelector('input[name="anonymous"]')).toBeNull();
  });

  it('picks the first match with Enter and the arrows, as the tithe does, without an anonymous option in the way', () => {
    const onPick = vi.fn();
    const search = offeringPicker(onPick);

    fireEvent.change(search, { target: { value: 'prueba' } });
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Ana Prueba· persona',
      'Beto Prueba· persona',
      'Carla Prueba· persona',
    ]);
    fireEvent.keyDown(search, { key: 'ArrowDown' });
    fireEvent.keyDown(search, { key: 'Enter' });

    expect(onPick).toHaveBeenCalledWith(MEMBERS[1]);
    expect(document.querySelector<HTMLInputElement>('input[name="memberId"]')?.value).toBe('2');
  });

  it('lets the member chosen be changed, and offers to create a new one when nobody matches', () => {
    const onPick = vi.fn();
    const search = offeringPicker(onPick);
    fireEvent.change(search, { target: { value: 'ana' } });
    fireEvent.click(screen.getByRole('option', { name: /Ana Prueba/ }));

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar miembro' }));
    expect(onPick).toHaveBeenLastCalledWith(null);

    fireEvent.change(screen.getByRole('combobox', { name: '¿De quién? (opcional)' }), { target: { value: 'Zoe Nueva' } });
    expect(screen.getByRole('option', { name: 'Crear «Zoe Nueva»' })).toBeTruthy();
  });
});
