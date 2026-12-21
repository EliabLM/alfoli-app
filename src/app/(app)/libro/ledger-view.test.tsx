import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LedgerRow } from '@/domain/ledger';
import type { PagesRequest } from '../use-pages';
import { LedgerView } from './ledger-view';
import type { LedgerBook } from './load-book';

const address = vi.hoisted(() => ({ query: '' }));
vi.mock('next/navigation', () => ({ usePathname: () => '/libro', useSearchParams: () => new URLSearchParams(address.query) }));
vi.mock('next/link', () => ({ default: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => <a href={href} {...props}>{children}</a> }));
vi.mock('./actions', () => ({}));

beforeEach(() => {
  address.query = '';
});
afterEach(cleanup);

const row = (index: number): LedgerRow => ({
  id: `e-${index}`,
  type: 'INCOME',
  date: '2026-12-05',
  concept: `Ofrenda ${index}`,
  fundId: 'f-gn',
  fundName: 'General',
  toFundId: null,
  accountId: 'a-ef',
  accountName: 'Efectivo',
  ministryId: null,
  ministryName: null,
  lineItemId: null,
  lineItemName: null,
  relatedParty: false,
  amount: 1_000_00n,
  transfer: null,
  income: 1_000_00n,
  expense: null,
  net: 1_000_00n,
  memberId: null,
  memberName: null,
  anonymous: false,
  balance: BigInt(index) * 1_000_00n,
  reconciled: false,
  reversal: null,
  reversed: false,
  reversible: false,
});

const book = (over: Partial<LedgerBook> = {}): LedgerBook => ({
  page: { rows: Array.from({ length: 30 }, (_, index) => row(50 - index)), total: 50, nextCursor: 'after 21' },
  entryCount: 50,
  pendingCount: 50,
  options: { ministries: [], lineItems: [], members: [], accounts: [{ id: 'a-ef', name: 'Efectivo', active: true }] },
  filters: {},
  summary: null,
  query: '',
  revision: 1,
  byAccount: [{ accountId: 'a-ef', name: 'Efectivo', active: true, balance: 50_000_00n }],
  total: 50_000_00n,
  relatedParty: { rows: [], total: 0n },
  overdrawnAccounts: [],
  accounts: [{ id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true }],
  titheTotals: { fortnight: { total: 0n, envelopes: 0n, transfers: 0n, reversals: 0n }, previous: { balance: 0n, closed: null } } as unknown as LedgerBook['titheTotals'],
  ...over,
});

const none = book({ page: { rows: [], total: 0, nextCursor: null }, query: 'estado=conciliado', filters: { status: 'RECONCILED' } });

function open(initial: LedgerBook = book(), canWrite = false) {
  const asked: { request: PagesRequest; reply: (value: LedgerBook) => Promise<void> }[] = [];
  const load = (request: PagesRequest) =>
    new Promise<LedgerBook>((resolve) => {
      asked.push({ request, reply: (value) => act(async () => resolve(value)) });
    });
  const view = (
    <LedgerView
      churchName="Iglesia de Prueba"
      lastReconciliation="Todavía no hay conciliaciones."
      canWrite={canWrite}
      initialBook={initial}
      funds={[]}
      ministries={[]}
      lineItems={[]}
      members={[]}
      today="2026-12-12"
      incomeDate="2026-12-15"
      load={load}
    />
  );
  const { rerender } = render(view);
  const filterBy = (query: string) => {
    address.query = query;
    rerender(<div />);
    rerender(view);
  };
  return { asked, filterBy };
}

const table = () => within(screen.getByRole('region', { name: 'Movimientos' }));

describe('LedgerView: the pages of the book', () => {
  it('puts the next page under the first one', async () => {
    const { asked } = open();
    expect(table().getByText('30 de 50 movimientos')).toBeTruthy();

    fireEvent.click(table().getByRole('button', { name: 'Cargar más' }));
    expect(asked[0].request).toEqual({ query: '', after: 'after 21' });
    await asked[0].reply(book({ page: { rows: Array.from({ length: 20 }, (_, index) => row(20 - index)), total: 50, nextCursor: null } }));

    expect(table().getAllByRole('row')).toHaveLength(51);
    expect(table().getByText('50 movimientos. No hay más.')).toBeTruthy();
  });

  it('does not count the rows of before as the ones of the new filter', async () => {
    const { asked, filterBy } = open();
    filterBy('estado=conciliado');

    expect(asked.at(-1)!.request.query).toBe('estado=conciliado');
    expect(screen.getByText('Filtrando…')).toBeTruthy();
    expect(screen.queryByText(/de 50 movimientos/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cargar más' })).toBeNull();

    await asked.at(-1)!.reply(none);
    expect(screen.getByText('Sin resultados')).toBeTruthy();
    expect(table().getByText('Ningún movimiento coincide con los filtros.')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Saldos por cuenta' }).textContent).toContain('$50.000');
  });
});

describe('LedgerView: the common filter bar (#257)', () => {
  const offered = { ministries: [{ id: 'm-1', name: 'Alabanzas' }], lineItems: [], members: [], accounts: [{ id: 'a-ef', name: 'Efectivo', active: true }] };

  it('picks a filter in its pill, and puts it in the address', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    open(book({ options: offered }));

    fireEvent.click(within(table().getByRole('group', { name: 'Filtros del libro' })).getByRole('button', { name: 'Ministerio' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Ministerio' })).getByRole('button', { name: 'Alabanzas' }));

    expect(replace).toHaveBeenLastCalledWith(null, '', '/libro?ministerio=m-1');
    replace.mockRestore();
  });

  it('lists what is put, each one with a way to take it away', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    address.query = 'ministerio=m-1&estado=pendiente';
    open(book({ options: offered, filters: { ministryId: 'm-1', status: 'PENDING' }, query: 'ministerio=m-1&estado=pendiente' }));

    const applied = within(table().getByRole('group', { name: 'Filtros puestos' }));
    expect(applied.getByText('30 de 50 movimientos')).toBeTruthy();
    fireEvent.click(applied.getByRole('button', { name: 'Quitar el filtro Alabanzas' }));
    expect(replace).toHaveBeenLastCalledWith(null, '', '/libro?estado=pendiente');
    fireEvent.click(applied.getByRole('button', { name: 'Quitar filtros' }));
    expect(replace).toHaveBeenLastCalledWith(null, '', '/libro');
    replace.mockRestore();
  });

  it('when nothing matches, says the data is still there and offers to take the filters away', () => {
    address.query = 'estado=conciliado';
    open(none);

    expect(table().getByText('Los datos siguen ahí: pruebe con otros filtros o quítelos.')).toBeTruthy();
    expect(table().queryByRole('table')).toBeNull();
    expect(table().getAllByRole('button', { name: 'Quitar filtros' }).length).toBeGreaterThan(0);
  });
});

describe('LedgerView: dates, kind and the summary of the range (#259)', () => {
  const summary = { income: 2_000_00n, expense: 500_00n, balances: { before: 100_00n, after: 1_600_00n } };
  const filters = () => within(table().getByRole('group', { name: 'Filtros del libro' }));
  const withReplace = (run: (replace: ReturnType<typeof vi.spyOn>) => void) => {
    const replace = vi.spyOn(window.history, 'replaceState');
    run(replace);
    replace.mockRestore();
  };

  it('offers Fechas and Tipo before the filters it had', () => {
    open();

    expect(filters().getAllByRole('button').map((pill) => pill.textContent)).toEqual([
      'Fechas',
      'Tipo',
      'Cuenta',
      'Ministerio',
      'Rubro',
      'Miembro',
      'Estado',
    ]);
  });

  it('picks several kinds, and writes them and the shortcut of dates in the address', () => {
    withReplace((replace) => {
      address.query = 'tipo=diezmo';
      open(book({ filters: { kinds: ['TITHE'] }, query: 'tipo=diezmo' }));

      fireEvent.click(filters().getByRole('button', { name: 'Tipo: Diezmo' }));
      const kinds = within(screen.getByRole('dialog', { name: 'Tipo' }));
      expect(kinds.getAllByRole('button')).toHaveLength(7);
      fireEvent.click(kinds.getByRole('button', { name: 'Ofrenda' }));
      expect(replace).toHaveBeenLastCalledWith(null, '', '/libro?tipo=diezmo%2Cofrenda');

      fireEvent.click(filters().getByRole('button', { name: 'Fechas' }));
      fireEvent.click(within(screen.getByRole('dialog', { name: 'Fechas' })).getByRole('button', { name: 'Quincena anterior' }));
      expect(replace).toHaveBeenLastCalledWith(null, '', '/libro?desde=2026-11-16&hasta=2026-11-30&tipo=diezmo');
    });
  });

  it('puts the summary of the range where the balances were, and brings them back without dates', async () => {
    const dated = book({ filters: { from: '2026-12-01', to: '2026-12-15' }, summary, query: 'desde=2026-12-01&hasta=2026-12-15' });
    address.query = dated.query;
    const { asked, filterBy } = open(dated);

    expect(screen.getByRole('region', { name: 'Resumen del rango' }).textContent).toContain('$1.600');
    expect(screen.queryByRole('region', { name: 'Saldos por cuenta' })).toBeNull();

    filterBy('');
    await asked.at(-1)!.reply(book());
    expect(screen.queryByRole('region', { name: 'Resumen del rango' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Saldos por cuenta' })).toBeTruthy();
  });

  it('names in the summary the account the book is filtered by', () => {
    const accounts = [{ id: 'a-ef', name: 'Efectivo', active: true }];
    address.query = 'desde=2026-12-01&cuenta=a-ef';
    open(
      book({
        options: { ministries: [], lineItems: [], members: [], accounts },
        filters: { from: '2026-12-01', accountId: 'a-ef' },
        summary,
        query: address.query,
      }),
    );

    expect(screen.getByRole('region', { name: 'Resumen del rango' }).textContent).toContain('Es el resumen de Efectivo');
  });

  it('does not say the list is filtered when the dates are swapped', () => {
    address.query = 'desde=2026-12-15&hasta=2026-12-01';
    open(
      book({
        page: { rows: [row(1)], total: 1, nextCursor: null },
        filters: { from: '2026-12-15', to: '2026-12-01' },
        query: address.query,
      }),
    );

    expect(table().getByText('1 movimiento. No hay más.')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Saldos por cuenta' })).toBeTruthy();
  });
});

describe('LedgerView: editing and reversing from the filtered book (issue 319)', () => {
  const rows = [row(2), { ...row(1), reconciled: true, reversible: true }];
  const filtered = book({ page: { rows, total: 2, nextCursor: null }, query: 'desde=2026-12-01&tipo=ofrenda' });
  const links = () =>
    table()
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));

  it('takes the filters along in the address of each link', () => {
    address.query = 'desde=2026-12-01&tipo=ofrenda&miembro=m-borrado';
    open(filtered, true);

    expect(new Set(links())).toEqual(
      new Set(['/libro/e-2/editar?desde=2026-12-01&tipo=ofrenda', '/libro/e-1/anular?desde=2026-12-01&tipo=ofrenda']),
    );
  });

  it('adds nothing to the address when there are no filters', () => {
    open(book({ page: { rows, total: 2, nextCursor: null } }), true);

    expect(new Set(links())).toEqual(new Set(['/libro/e-2/editar', '/libro/e-1/anular']));
  });
});

describe('LedgerView: the entry just saved, further down than what is on screen (#421)', () => {
  const saved = { row: row(1), position: 49 };
  const lines = () => table().getAllByRole('row');

  it('shows it highlighted under the page, and says how many are not loaded between them', () => {
    open(book({ saved }));

    expect(lines()).toHaveLength(33);
    expect(lines().at(-2)!.textContent).toBe('Entre los de arriba y el que guardó hay 19 movimientos sin cargar.');
    expect(lines().at(-1)!.textContent).toContain('Ofrenda 1');
    expect(lines().at(-1)!.textContent).toContain('$1.000');
    expect(lines().at(-1)!.className).toContain('bg-new-row');
    const card = table().getAllByRole('listitem').at(-1)!;
    expect(card.textContent).toContain('Ofrenda 1');
    expect(card.className).toContain('bg-new-row');
    expect(table().getByText('31 de 50 movimientos', { selector: '[role="status"]' })).toBeTruthy();
  });

  it('says nothing of a gap when it comes right after the page', () => {
    open(book({ saved: { row: row(20), position: 30 } }));

    expect(lines()).toHaveLength(32);
    expect(table().queryByText(/sin cargar/)).toBeNull();
  });

  it('shows it only once, in its place, when the pages reach it', async () => {
    const { asked } = open(book({ saved }));

    fireEvent.click(table().getByRole('button', { name: 'Cargar más' }));
    await asked[0].reply(book({ page: { rows: Array.from({ length: 20 }, (_, index) => row(20 - index)), total: 50, nextCursor: null } }));

    expect(lines()).toHaveLength(51);
    expect(table().queryByText(/sin cargar/)).toBeNull();
    expect(table().getByText('50 movimientos. No hay más.')).toBeTruthy();
  });
});
