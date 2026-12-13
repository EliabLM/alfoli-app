import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DateRange } from '@/domain/date-filters';
import { FilterBar, NoResults, type Filter } from './filter-bar';

afterEach(cleanup);

const people = [
  { value: 'u-1', label: 'Lucía Inventada' },
  { value: 'u-2', label: 'Samuel Inventado' },
];
const topics = [
  { value: 'funds', label: 'Fondos y salidas' },
  { value: 'members', label: 'Miembros' },
];

function Bar({ waiting = false, shown = 30, total = 38, onClear = () => {}, seen }: { waiting?: boolean; shown?: number; total?: number; onClear?: () => void; seen?: (state: unknown) => void }) {
  const [range, setRange] = useState<DateRange>({});
  const [who, setWho] = useState<string[]>([]);
  const [about, setAbout] = useState<string[]>([]);
  seen?.({ range, who, about });
  const filters: Filter[] = [
    { key: 'dates', label: 'Fechas', type: 'dates', range, today: '2026-12-12', onChange: setRange },
    { key: 'who', label: 'Quién', type: 'options', options: people, selected: who, sheet: 'chips', onChange: setWho },
    { key: 'about', label: 'Sobre qué', type: 'options', options: topics, selected: about, multiple: true, sheet: 'chips', onChange: setAbout },
  ];
  return (
    <FilterBar
      title="Registros"
      titleId="records-title"
      groupLabel="Filtros de la bitácora"
      sheetTitle="Filtrar la bitácora"
      filters={filters}
      shown={shown}
      total={total}
      noun={['registro', 'registros']}
      waiting={waiting}
      onClear={() => {
        setRange({});
        setWho([]);
        setAbout([]);
        onClear();
      }}
    />
  );
}

function open(props: Parameters<typeof Bar>[0] = {}) {
  const seen = vi.fn();
  render(<Bar {...props} seen={seen} />);
  return { state: () => seen.mock.lastCall![0] };
}

const pills = () => within(screen.getByRole('group', { name: 'Filtros de la bitácora' }));
const applied = () => within(screen.getByRole('group', { name: 'Filtros puestos' }));
const press = (place: ReturnType<typeof within>, name: string | RegExp) => fireEvent.click(place.getByRole('button', { name }));
const popover = (name: string) => within(screen.getByRole('dialog', { name }));

describe('FilterBar: the pills of a wide screen', () => {
  it('opens one filter at a time, picks one and closes', () => {
    const { state } = open();

    press(pills(), 'Quién');
    press(popover('Quién'), 'Lucía Inventada');

    expect(state()).toMatchObject({ who: ['u-1'] });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(pills().getByRole('button', { name: 'Quién: Lucía Inventada' }).getAttribute('aria-expanded')).toBe('false');
  });

  it('takes the only choice away when it is pressed again', () => {
    const { state } = open();
    press(pills(), 'Quién');
    press(popover('Quién'), 'Lucía Inventada');
    press(pills(), 'Quién: Lucía Inventada');
    expect(popover('Quién').getByRole('button', { name: 'Lucía Inventada' }).getAttribute('aria-pressed')).toBe('true');

    press(popover('Quién'), 'Lucía Inventada');

    expect(state()).toMatchObject({ who: [] });
  });

  it('takes several where it can, and stays open', () => {
    const { state } = open();

    press(pills(), 'Sobre qué');
    press(popover('Sobre qué'), 'Miembros');
    press(popover('Sobre qué'), 'Fondos y salidas');

    expect(state()).toMatchObject({ about: ['funds', 'members'] });
    expect(pills().getByRole('button', { name: 'Sobre qué: Sobre qué · 2' })).toBeTruthy();
  });

  it('closes with Escape and when something else is pressed', () => {
    open();
    press(pills(), 'Quién');
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Quién' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    press(pills(), 'Quién');
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('writes both dates with a shortcut, marks it, and takes them away when pressed again', () => {
    const { state } = open();
    press(pills(), 'Fechas');

    press(popover('Fechas'), 'Quincena anterior');
    expect(state()).toMatchObject({ range: { from: '2026-11-16', to: '2026-11-30' } });
    expect(popover('Fechas').getByRole('button', { name: 'Quincena anterior' }).getAttribute('aria-pressed')).toBe('true');
    expect((popover('Fechas').getByLabelText('Desde') as HTMLInputElement).value).toBe('2026-11-16');

    press(popover('Fechas'), 'Quincena anterior');
    expect(state()).toMatchObject({ range: {} });
  });

  it('takes only one of the two dates', () => {
    const { state } = open();
    press(pills(), 'Fechas');

    fireEvent.change(popover('Fechas').getByLabelText('Hasta'), { target: { value: '2026-11-30' } });

    expect(state()).toMatchObject({ range: { to: '2026-11-30' } });
    expect(applied().getByRole('button', { name: 'Quitar el filtro Hasta 30 nov 2026' })).toBeTruthy();
  });

  it('warns when the first date is after the last, and does not count it as put', () => {
    open();
    press(pills(), 'Fechas');

    fireEvent.change(popover('Fechas').getByLabelText('Desde'), { target: { value: '2026-11-30' } });
    fireEvent.change(popover('Fechas').getByLabelText('Hasta'), { target: { value: '2026-11-01' } });

    expect(popover('Fechas').getByRole('alert').textContent).toBe('La fecha Desde va después de Hasta. Cámbiela para filtrar.');
    expect(screen.queryByRole('group', { name: 'Filtros puestos' })).toBeNull();
  });
});

describe('FilterBar: what is put', () => {
  it('says nothing while there is no filter', () => {
    open();

    expect(screen.queryByRole('group', { name: 'Filtros puestos' })).toBeNull();
  });

  it('counts, lists each choice with a way to take it away, and takes all away', () => {
    const onClear = vi.fn();
    const { state } = open({ onClear });
    press(pills(), 'Sobre qué');
    press(popover('Sobre qué'), 'Miembros');
    press(popover('Sobre qué'), 'Fondos y salidas');

    expect(applied().getByText('30 de 38 registros')).toBeTruthy();
    press(applied(), 'Quitar el filtro Miembros');
    expect(state()).toMatchObject({ about: ['funds'] });

    press(applied(), 'Quitar filtros');
    expect(onClear).toHaveBeenCalledOnce();
    expect(state()).toEqual({ range: {}, who: [], about: [] });
  });

  it('does not count the rows of before while the filtered ones arrive', () => {
    open({ waiting: true });
    press(pills(), 'Quién');
    press(popover('Quién'), 'Lucía Inventada');

    expect(applied().getByText('Filtrando…')).toBeTruthy();
    expect(screen.queryByText(/de 38/)).toBeNull();
  });
});

describe('FilterBar: the sheet of a phone', () => {
  it('filters with every touch, and the button says how many are left and closes it', () => {
    const { state } = open({ total: 10, shown: 10 });

    fireEvent.click(screen.getByRole('button', { name: 'Filtrar' }));
    const sheet = popover('Filtrar la bitácora');
    press(sheet, 'Este año');
    press(sheet, 'Samuel Inventado');
    press(sheet, 'Miembros');

    expect(state()).toEqual({ range: { from: '2026-01-01', to: '2026-12-31' }, who: ['u-2'], about: ['members'] });
    expect(screen.getByRole('button', { name: 'Filtrar, 3 filtros puestos', hidden: true })).toBeTruthy();
    press(sheet, 'Ver 10 registros');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('does not let the sheet close as done with the dates backwards', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Filtrar' }));
    const sheet = popover('Filtrar la bitácora');

    fireEvent.change(sheet.getByLabelText('Desde'), { target: { value: '2026-11-30' } });
    fireEvent.change(sheet.getByLabelText('Hasta'), { target: { value: '2026-11-01' } });

    expect((sheet.getByRole('button', { name: 'Revise las fechas' }) as HTMLButtonElement).disabled).toBe(true);
    expect((sheet.getByRole('button', { name: 'Quitar filtros' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('offers a list where the filter asks for one', () => {
    const onChange = vi.fn();
    render(
      <FilterBar
        title="Movimientos"
        titleId="t"
        groupLabel="Filtros del libro"
        sheetTitle="Filtrar el libro"
        filters={[{ key: 'accountId', label: 'Cuenta', type: 'options', options: people, selected: [], sheet: 'select', all: 'Todas las cuentas', onChange }]}
        shown={3}
        total={3}
        noun={['movimiento', 'movimientos']}
        waiting={false}
        onClear={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Filtrar' }));
    fireEvent.change(popover('Filtrar el libro').getByLabelText('Cuenta'), { target: { value: 'u-2' } });

    expect(onChange).toHaveBeenCalledWith(['u-2']);
  });
});

describe('NoResults', () => {
  it('says that the data is still there and takes the filters away', () => {
    const onClear = vi.fn();
    render(<NoResults title="Ningún registro coincide con los filtros." onClear={onClear} />);

    expect(screen.getByText('Ningún registro coincide con los filtros.')).toBeTruthy();
    expect(screen.getByText('Los datos siguen ahí: pruebe con otras fechas o quite los filtros.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(onClear).toHaveBeenCalledOnce();
  });
});

function Inline({ total = 3, seen }: { total?: number; seen: (state: unknown) => void }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<string[]>([]);
  seen({ search, status });
  const filters: Filter[] = [
    { key: 'search', label: 'Buscar por nombre o apellido', type: 'search', value: search, onChange: setSearch },
    {
      key: 'status',
      label: 'Estado',
      type: 'options',
      all: 'Todos',
      allCount: 3,
      options: [
        { value: 'ACTIVE', label: 'Activos', count: 2 },
        { value: 'INACTIVE', label: 'Desactivados', count: 1 },
      ],
      selected: status,
      sheet: 'chips',
      onChange: setStatus,
    },
  ];
  return (
    <FilterBar
      inline
      title="Lista"
      titleId="list-title"
      filters={filters}
      shown={total}
      total={total}
      noun={['miembro', 'miembros']}
      waiting={false}
      onClear={() => {
        setSearch('');
        setStatus([]);
      }}
    />
  );
}

describe('FilterBar: the filters in sight, without a sheet', () => {
  const inline = () => {
    const seen = vi.fn();
    render(<Inline seen={seen} />);
    return () => seen.mock.lastCall![0];
  };
  const box = () => screen.getByRole<HTMLInputElement>('searchbox', { name: 'Buscar por nombre o apellido' });
  const states = () => within(screen.getByRole('group', { name: 'Estado' }));
  const pressed = () =>
    states()
      .getAllByRole('button')
      .map((button) => [button.textContent, button.getAttribute('aria-pressed')]);

  it('shows the search and the states with their count, and no button to open a sheet', () => {
    inline();

    expect(box().value).toBe('');
    expect(pressed()).toEqual([
      ['Todos · 3', 'true'],
      ['Activos · 2', 'false'],
      ['Desactivados · 1', 'false'],
    ]);
    expect(screen.queryByRole('button', { name: /^Filtrar/ })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Filtros puestos' })).toBeNull();
  });

  it('picks one state at a time, and Todos takes it away', () => {
    const state = inline();

    press(states(), 'Desactivados · 1');
    press(states(), 'Desactivados · 1');
    expect(state()).toMatchObject({ status: ['INACTIVE'] });

    press(states(), 'Todos · 3');
    expect(state()).toMatchObject({ status: [] });
  });

  it('shows what is set, the typed name between quotes, and takes each one away', () => {
    const state = inline();
    fireEvent.change(box(), { target: { value: ' munoz ' } });
    press(states(), 'Activos · 2');

    expect(applied().getByText('3 de 3 miembros')).toBeTruthy();
    press(applied(), 'Quitar el filtro «munoz»');
    press(applied(), 'Quitar el filtro Activos');

    expect(state()).toEqual({ search: '', status: [] });
  });

  it('erases the search from the box itself', () => {
    const state = inline();
    fireEvent.change(box(), { target: { value: 'ana' } });

    fireEvent.click(screen.getByRole('button', { name: 'Borrar búsqueda' }));

    expect(state()).toMatchObject({ search: '' });
  });
});

describe('NoResults with another way out', () => {
  it('offers it next to removing the filters', () => {
    render(
      <NoResults title="Nada." onClear={() => {}}>
        <button type="button">Agregar</button>
      </NoResults>,
    );

    expect(screen.getByRole('button', { name: 'Quitar filtros' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Agregar' })).toBeTruthy();
  });
});

describe('FilterBar: options shown directly in the bar (issue 262)', () => {
  function Direct({ seen }: { seen: (sides: string[]) => void }) {
    const [sides, setSides] = useState<string[]>([]);
    seen(sides);
    return (
      <FilterBar
        title="Movimientos"
        titleId="fund-title"
        groupLabel="Filtros del libro del fondo"
        sheetTitle="Filtrar el libro del fondo"
        filters={[
          {
            key: 'sides',
            label: 'Entra o sale',
            type: 'options',
            options: [
              { value: 'IN', label: 'Entra' },
              { value: 'OUT', label: 'Sale' },
            ],
            selected: sides,
            multiple: true,
            direct: true,
            sheet: 'chips',
            onChange: setSides,
          },
        ]}
        shown={3}
        total={3}
        noun={['movimiento', 'movimientos']}
        waiting={false}
        onClear={() => setSides([])}
      />
    );
  }
  const group = () => within(screen.getByRole('group', { name: 'Filtros del libro del fondo' }));

  it('has one button per option, without a menu, and takes several', () => {
    const seen = vi.fn();
    render(<Direct seen={seen} />);

    press(group(), 'Sale');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(group().getByRole('button', { name: 'Sale' }).getAttribute('aria-pressed')).toBe('true');
    press(group(), 'Entra');

    expect(seen.mock.lastCall![0]).toEqual(['IN', 'OUT']);
    press(group(), 'Sale');
    expect(seen.mock.lastCall![0]).toEqual(['IN']);
  });

  it('in the sheet shows them as chips, with no extra hint', () => {
    render(<Direct seen={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: 'Filtrar' }));
    const sheet = within(screen.getByRole('dialog', { name: 'Filtrar el libro del fondo' }));

    expect(sheet.getByRole('button', { name: 'Entra' })).toBeTruthy();
    expect(sheet.queryByText('Puede escoger varios')).toBeNull();
  });
});
