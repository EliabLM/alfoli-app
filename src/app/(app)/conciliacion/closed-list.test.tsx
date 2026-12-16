import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PagesRequest } from '../use-pages';
import { toClosedItem, type ClosedBook, type ClosedItem } from './closed-items';
import { ClosedList } from './closed-list';

const address = vi.hoisted(() => ({ query: '' }));
vi.mock('next/navigation', () => ({ usePathname: () => '/conciliacion', useSearchParams: () => new URLSearchParams(address.query) }));

beforeEach(() => {
  address.query = '';
});
afterEach(cleanup);

const item = (index: number, over: Partial<ClosedItem> = {}): ClosedItem => ({
  id: `r-${index}`,
  name: `Quincena ${index}`,
  meeting: '6-dic-2026',
  movements: 12,
  how: { text: 'Cuadró en las dos cuentas', warns: false },
  ...over,
});
const items = (from: number, count: number) => Array.from({ length: count }, (_, index) => item(from - index));

const book = ({ rows, total = rows.length, nextCursor = null, ...over }: Partial<ClosedBook> & { rows: ClosedItem[]; total?: number; nextCursor?: string | null }): ClosedBook => ({
  page: { rows, total, nextCursor },
  query: '',
  revision: 1,
  filters: {},
  ...over,
});

function open(initial: ClosedBook) {
  const asked: { request: PagesRequest; reply: (value: ClosedBook) => Promise<void>; fail: () => Promise<void> }[] = [];
  const load = (request: PagesRequest) =>
    new Promise<ClosedBook>((resolve, reject) => {
      asked.push({
        request,
        reply: (value) => act(async () => resolve(value)),
        fail: () => act(async () => reject(new Error('sin red'))),
      });
    });
  const view = () => <ClosedList today="2026-12-12" initial={initial} load={load} />;
  const { rerender } = render(view());
  const filterBy = (query: string) => {
    address.query = query;
    rerender(view());
  };
  return { asked, filterBy };
}

const list = () => within(screen.getByRole('region', { name: 'Conciliaciones cerradas' }));
const table = () => within(list().getByRole('table'));

describe('toClosedItem: one closed reconciliation as the list shows it', () => {
  const reconciliation = {
    id: 'r-1',
    status: 'CLOSED' as const,
    title: 'Reunión inventada',
    fortnight: '2026-11-30',
    meetingDate: '2026-12-06',
    openedAt: new Date('2026-12-06T15:00:00Z'),
    closedAt: new Date('2026-12-06T20:00:00Z'),
    opening: false,
    attendees: [],
    entryCount: 12,
    titheTransfer: null,
    differences: [
      { accountId: 'a', name: 'Efectivo', kind: 'CASH' as const, active: true, expected: 100n, real: 100n, difference: 0n, note: null },
    ],
  };

  it('names it by its saved title and says when they met and how it squared', () => {
    expect(toClosedItem(reconciliation)).toEqual({
      id: 'r-1',
      name: 'Reunión inventada',
      meeting: '6-dic-2026',
      movements: 12,
      how: { text: 'Cuadró en la cuenta', warns: false },
    });
  });

  it('calls the first one by its title too', () => {
    expect(toClosedItem({ ...reconciliation, opening: true, title: 'Saldos iniciales' }).name).toBe('Saldos iniciales');
  });
});

describe('Conciliaciones cerradas: pages and dates (#260)', () => {
  it('shows each one in the table and the phone list of the Design, with a way to its minutes', () => {
    open(book({ rows: [item(1, { how: { text: 'Efectivo: Falta $20.000', warns: true } })] }));

    expect(table().getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Quincena',
      'Reunión',
      'Movimientos',
      'Cómo cerró',
      'Estado',
    ]);
    const row = table().getAllByRole('row')[1];
    expect(row.textContent).toContain('6-dic-2026');
    expect(row.textContent).toContain('Efectivo: Falta $20.000');
    expect(row.textContent).toContain('Cerrada');
    expect(within(row).getByRole('link', { name: 'Ver acta: Quincena 1' }).getAttribute('href')).toBe('/conciliacion/r-1');
    const card = list().getByRole('listitem');
    expect(card.textContent).toContain('Reunión del 6-dic-2026 · 12 movimientos');
    expect(within(card).getByRole('link', { name: /Ver acta: Quincena 1/ }).getAttribute('href')).toBe('/conciliacion/r-1');
  });

  it('asks again when it opens, so that going back does not show an old list', () => {
    const { asked } = open(book({ rows: items(2, 2) }));

    expect(asked.map(({ request }) => request)).toEqual([{ query: '', size: 2 }]);
  });

  it('opens with a page, the total and «Cargar más», which adds the next one below', async () => {
    const { asked } = open(book({ rows: items(38, 30), total: 38, nextCursor: 'c-9' }));
    expect(list().getByText('30 de 38 conciliaciones')).toBeTruthy();

    fireEvent.click(list().getByRole('button', { name: 'Cargar más' }));
    expect(asked[1].request).toEqual({ query: '', after: 'c-9' });
    await asked[1].reply(book({ rows: items(8, 8), total: 38 }));

    expect(table().getAllByRole('row')).toHaveLength(39);
    expect(list().getByText('38 conciliaciones. No hay más.')).toBeTruthy();
  });

  it('puts the dates chosen in the address', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    open(book({ rows: items(2, 2) }));

    fireEvent.click(list().getByRole('button', { name: 'Fechas' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Fechas' })).getByRole('button', { name: 'Este año' }));

    expect(replace).toHaveBeenLastCalledWith(null, '', '/conciliacion?desde=2026-01-01&hasta=2026-12-31');
    replace.mockRestore();
  });

  it('asks the server for what the address says, without counting the rows of before', async () => {
    const { asked, filterBy } = open(book({ rows: items(38, 30), total: 38, nextCursor: 'c-9' }));

    filterBy('desde=2026-01-01');
    expect(asked[1].request).toEqual({ query: 'desde=2026-01-01' });
    expect(list().getByText('Filtrando…')).toBeTruthy();

    await asked[1].reply(book({ rows: items(2, 2), query: 'desde=2026-01-01', filters: { from: '2026-01-01' } }));
    expect(list().getByText('2 de 2 conciliaciones')).toBeTruthy();
    expect(list().getByRole('button', { name: 'Quitar el filtro Desde 1 ene 2026' })).toBeTruthy();
    expect(list().getByText('2 conciliaciones con estos filtros.')).toBeTruthy();
  });

  it('says when nothing matches and offers to take the dates away', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    address.query = 'desde=2024-01-01&hasta=2024-12-31';
    open(book({ rows: [], query: address.query, filters: { from: '2024-01-01', to: '2024-12-31' } }));

    expect(list().getByText('Ninguna conciliación cerrada coincide con las fechas.')).toBeTruthy();
    const [quit] = list().getAllByRole('button', { name: 'Quitar filtros' }).reverse();
    fireEvent.click(quit);
    expect(replace).toHaveBeenLastCalledWith(null, '', '/conciliacion');
    replace.mockRestore();
  });

  it('offers no dates while none has been closed', () => {
    open(book({ rows: [] }));

    expect(list().getByText('Todavía no hay conciliaciones cerradas.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Filtrar' })).toBeNull();
  });

  it('says that they did not arrive, without showing the ones of before', async () => {
    const { asked, filterBy } = open(book({ rows: items(2, 2) }));

    filterBy('desde=2026-01-01');
    await asked[1].fail();

    expect(screen.getByText('No pudimos cargar las conciliaciones cerradas')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));
    expect(asked[2].request).toEqual({ query: 'desde=2026-01-01' });
  });
});
