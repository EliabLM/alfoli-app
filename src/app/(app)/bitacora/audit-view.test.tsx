import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PagesRequest } from '../use-pages';
import { AuditView } from './audit-view';
import { toAuditItem, type AuditBook, type AuditItem } from './items';

const address = vi.hoisted(() => ({ query: '' }));
vi.mock('next/navigation', () => ({ usePathname: () => '/bitacora', useSearchParams: () => new URLSearchParams(address.query) }));

beforeEach(() => {
  address.query = '';
});
afterEach(cleanup);

const book = ({ items, total = items.length, nextCursor = null, ...over }: Partial<AuditBook> & { items: AuditItem[]; total?: number; nextCursor?: string | null }): AuditBook => ({
  page: { rows: items, total, nextCursor },
  query: '',
  revision: 1,
  filters: {},
  people: [{ id: 'u-1', name: 'Lucía Vargas Ríos' }],
  ...over,
});

const nameChange = toAuditItem(
  {
    id: '1',
    seq: '1',
    at: new Date('2026-12-14T14:12:00Z'),
    who: { name: 'Lucía Vargas Ríos', role: 'TREASURER' },
    action: 'user.nameChanged',
    entity: 'User',
    label: { sentence: 'cambió su nombre', badge: 'Cambió su nombre', title: 'Nombre cambiado', tone: 'edit', icon: 'edit' },
    what: 'Lucía Vargas Ríos',
    changes: [{ field: 'Nombre', before: 'Lucía Vargas', after: 'Lucía Vargas Ríos' }],
    reversal: null,
    deviceAt: null,
  },
  '2026-12-14',
);

describe('Bitácora: a change of name (ALF-95)', () => {
  it('the phone list says the name before and after, as the Design', () => {
    render(<AuditView churchName="Iglesia de Prueba" today="2026-12-14" initial={book({ items: [nameChange] })} load={vi.fn()} />);

    const row = within(screen.getByRole('region', { name: nameChange.dayText })).getByRole('link');
    expect(row.textContent).toContain('Lucía Vargas Ríos cambió su nombre');
    expect(row.textContent).toContain('Antes: Lucía Vargas · Después: Lucía Vargas Ríos');
  });
});

const passwordChange = toAuditItem(
  {
    id: '2',
    seq: '2',
    at: new Date('2026-12-14T14:15:00Z'),
    who: { name: 'Lucía Vargas Ríos', role: 'TREASURER' },
    action: 'user.passwordChanged',
    entity: 'User',
    label: { sentence: 'cambió su clave', badge: 'Cambió su clave', title: 'Clave cambiada', tone: 'edit', icon: 'edit' },
    what: 'Lucía Vargas Ríos',
    changes: [],
    reversal: null,
    deviceAt: null,
  },
  '2026-12-14',
);

describe('Bitácora: a change of password (ALF-111)', () => {
  it('the phone list says there is nothing of the password, instead of the name again', () => {
    render(<AuditView churchName="Iglesia de Prueba" today="2026-12-14" initial={book({ items: [passwordChange] })} load={vi.fn()} />);

    const row = within(screen.getByRole('region', { name: passwordChange.dayText })).getByRole('link');
    expect(row.textContent).toContain('Lucía Vargas Ríos cambió su clave');
    expect(row.textContent).toContain('Sin datos de la clave');
    expect(row.textContent?.split('Lucía Vargas Ríos')).toHaveLength(2);
  });
});

const record = (index: number): AuditItem => ({ ...nameChange, id: `r-${index}`, sentence: `hizo el cambio ${index}` });
const records = (from: number, count: number) => Array.from({ length: count }, (_, index) => record(from - index));

function open(initial: AuditBook) {
  const asked: { request: PagesRequest; reply: (value: AuditBook) => Promise<void>; fail: () => Promise<void> }[] = [];
  const load = (request: PagesRequest) =>
    new Promise<AuditBook>((resolve, reject) => {
      asked.push({
        request,
        reply: (value) => act(async () => resolve(value)),
        fail: () => act(async () => reject(new Error('sin red'))),
      });
    });
  const view = <AuditView churchName="Iglesia de Prueba" today="2026-12-14" initial={initial} load={load} />;
  const { rerender } = render(view);
  const filterBy = (query: string) => {
    address.query = query;
    rerender(<div />);
    rerender(view);
  };
  return { asked, filterBy };
}

const list = () => within(screen.getByRole('region', { name: 'Registros' }));
const table = () => within(list().getByRole('table'));

describe('Bitácora: pages and filters (#257)', () => {
  it('opens with a page, the total and «Cargar más», which adds the next one below', async () => {
    const { asked } = open(book({ items: records(38, 30), total: 38, nextCursor: '9' }));
    expect(list().getByText('30 de 38 registros')).toBeTruthy();

    fireEvent.click(list().getByRole('button', { name: 'Cargar más' }));
    expect(asked[0].request).toEqual({ query: '', after: '9' });
    await asked[0].reply(book({ items: records(8, 8), total: 38 }));

    expect(table().getAllByRole('row')).toHaveLength(39);
    expect(list().getByText('38 registros. No hay más.')).toBeTruthy();
  });

  it('puts in the address what is chosen', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    open(book({ items: records(2, 2) }));

    fireEvent.click(list().getByRole('button', { name: 'Sobre qué' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Sobre qué' })).getByRole('button', { name: 'Fondos y salidas' }));
    expect(replace).toHaveBeenLastCalledWith(null, '', '/bitacora?sobre=fondos');

    fireEvent.click(list().getByRole('button', { name: 'Quién' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Quién' })).getByRole('button', { name: 'Lucía Vargas Ríos' }));
    expect(replace).toHaveBeenLastCalledWith(null, '', '/bitacora?quien=u-1');
    replace.mockRestore();
  });

  it('asks the server for what the address says, without counting the rows of before', async () => {
    const { asked, filterBy } = open(book({ items: records(38, 30), total: 38, nextCursor: '9' }));

    filterBy('quien=u-1');
    expect(asked[0].request).toEqual({ query: 'quien=u-1' });
    expect(list().getByText('Filtrando…')).toBeTruthy();
    expect(list().queryByText(/de 38 registros/)).toBeNull();

    await asked[0].reply(book({ items: records(2, 2), query: 'quien=u-1', filters: { userId: 'u-1' } }));
    expect(list().getByText('2 de 2 registros')).toBeTruthy();
    expect(list().getByRole('button', { name: 'Quitar el filtro Lucía Vargas Ríos' })).toBeTruthy();
    expect(list().getByText('2 registros con estos filtros.')).toBeTruthy();
  });

  it('says when nothing matches and offers to take the filters away', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    address.query = 'sobre=miembros';
    open(book({ items: [], query: 'sobre=miembros', filters: { topics: ['members'] } }));

    expect(list().getByText('Ningún registro coincide con los filtros.')).toBeTruthy();
    expect(screen.queryByText('Todavía no hay nada en la bitácora.')).toBeNull();
    const [quit] = list().getAllByRole('button', { name: 'Quitar filtros' }).reverse();
    fireEvent.click(quit);
    expect(replace).toHaveBeenLastCalledWith(null, '', '/bitacora');
    replace.mockRestore();
  });

  it('offers no filters while the log is empty', () => {
    open(book({ items: [] }));

    expect(screen.getByText('Todavía no hay nada en la bitácora.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Filtrar' })).toBeNull();
  });

  it('keeps the filters in the way to an entry and back', () => {
    address.query = 'quien=u-1';
    open(book({ items: records(1, 1), query: 'quien=u-1', filters: { userId: 'u-1' } }));

    expect(list().getByRole('link').getAttribute('href')).toBe('/bitacora/r-1?quien=u-1');
  });

  it('says that the records did not arrive, without showing the ones of before', async () => {
    const { asked, filterBy } = open(book({ items: records(2, 2) }));

    filterBy('quien=u-1');
    await asked[0].fail();

    expect(screen.getByText('No pudimos cargar los registros')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));
    expect(asked[1].request).toEqual({ query: 'quien=u-1' });
  });
});

const sentLater = toAuditItem(
  {
    id: '3',
    seq: '3',
    at: new Date('2026-12-20T17:15:00Z'),
    who: { name: 'Lucía Vargas Ríos', role: 'TREASURER' },
    action: 'entry.created',
    entity: 'Entry',
    label: { sentence: 'registró un movimiento', badge: 'Registró', title: 'Movimiento registrado', tone: 'create', icon: 'money' },
    what: 'Diezmo · Familia Prueba',
    changes: [],
    reversal: null,
    deviceAt: new Date('2026-12-20T14:40:00Z'),
  },
  '2026-12-20',
);

describe('Bitácora: what was recorded without connection (issue 437)', () => {
  it('says on the phone and on the computer when it was recorded and when it was sent', () => {
    render(<AuditView churchName="Iglesia de Prueba" today="2026-12-20" initial={book({ items: [sentLater] })} load={vi.fn()} />);

    const note = 'Registrado sin conexión a las 9:40 a. m., enviado a las 12:15 p. m.';
    expect(within(screen.getByRole('region', { name: sentLater.dayText })).getByRole('link').textContent).toContain(note);
    expect(screen.getByRole('table').textContent).toContain(note);
  });
});
