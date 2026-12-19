import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MemberHistoryPage } from '@/server/treasury';
import { MemberHistoryView } from './member-history-view';

const address = vi.hoisted(() => ({ query: '' }));
vi.mock('next/navigation', async (actual) => ({
  ...(await actual()),
  usePathname: () => '/miembros/m-1',
  useSearchParams: () => new URLSearchParams(address.query),
}));

beforeEach(() => {
  address.query = '';
  vi.spyOn(window.history, 'replaceState').mockImplementation((_state, _title, url) => {
    address.query = String(url).split('?')[1] ?? '';
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const page = vi.fn<(memberId: string, request: { query: string; after?: string; size?: number }) => Promise<MemberHistoryPage>>();
const actions = { create: vi.fn(), update: vi.fn(), change: vi.fn(), load: async () => [], page };

const history = (over: Partial<MemberHistoryPage> = {}): MemberHistoryPage => ({
  member: { id: 'm-1', name: 'Ana Prueba', type: 'PERSON', active: true, titheCount: 1, lastTitheOn: '2026-12-01', total: 7_000_000n },
  page: {
    total: 2,
    nextCursor: null,
    rows: [
      { id: 'o1', date: '2026-12-10', kind: 'OFFERING', amount: 2_000_000n, accountId: 'nequi', reconciliationId: null, concept: 'Para el techo', reversal: null },
      { id: 't1', date: '2026-12-01', kind: 'TITHE', amount: 5_000_000n, accountId: 'efectivo', reconciliationId: 'q-nov', concept: null, reversal: null },
    ],
  },
  totals: { tithes: 5_000_000n, offerings: 2_000_000n, total: 7_000_000n },
  years: [2026],
  period: { year: 2026 },
  query: '',
  recorded: 2,
  revision: 0,
  accounts: { efectivo: 'Efectivo', nequi: 'Nequi del tesorero' },
  fortnights: { 'q-nov': '2026-11-30', 'q-dic': '2026-12-15' },
  ...over,
});

function open(data: MemberHistoryPage, { canWrite = true, backQuery = '', claims = true, change = actions.change } = {}) {
  render(<MemberHistoryView history={data} backQuery={backQuery} canWrite={canWrite} claims={claims} actions={{ ...actions, change }} />);
}

const lines = () => screen.getByRole('list', { name: 'Diezmos y ofrendas' });

describe('Historial del miembro: el encabezado (#363)', () => {
  it('shows the name, the type and the state of the member', () => {
    open(history());

    expect(screen.getByRole('heading', { level: 1, name: 'Ana Prueba' })).toBeDefined();
    expect(screen.getByText('Persona')).toBeDefined();
    expect(screen.getByText('Activo')).toBeDefined();
  });

  it('shows a deactivated member with its history, saying what that means', () => {
    open(history({ member: { ...history().member, active: false } }));

    expect(screen.getByText('Desactivado')).toBeDefined();
    expect(screen.getByText(/ya no aparece al registrar un diezmo nuevo/i)).toBeDefined();
    expect(within(lines()).getAllByRole('listitem')).toHaveLength(2);
  });

  it('goes back to Miembros keeping the search and the tab it had', () => {
    open(history(), { backQuery: 'buscar=ana&estado=activos' });

    expect(screen.getByRole('link', { name: /Volver a Miembros/ }).getAttribute('href')).toBe('/miembros?buscar=ana&estado=activos');
  });

  it('goes back to the plain list when it came without filters', () => {
    open(history());

    expect(screen.getByRole('link', { name: /Volver a Miembros/ }).getAttribute('href')).toBe('/miembros');
  });
});

describe('Historial del miembro: quién puede editar (#363)', () => {
  it('lets the treasurer open the form to edit the member', () => {
    open(history());

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));

    expect(screen.getByRole('dialog', { name: 'Editar miembro' })).toBeDefined();
  });

  it('gives the pastor no button to change anything', () => {
    open(history(), { canWrite: false });

    expect(screen.queryByRole('button', { name: /Editar/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Desactivar|Activar/ })).toBeNull();
  });
});

describe('Historial del miembro: las líneas (#363)', () => {
  it('shows each line with its date, kind, amount, account and fortnight', () => {
    open(history());
    const [offering, tithe] = within(lines()).getAllByRole('listitem');

    expect(offering.textContent).toContain('10-dic-2026');
    expect(offering.textContent).toContain('Ofrenda');
    expect(offering.textContent).toContain('$20.000');
    expect(offering.textContent).toContain('Nequi del tesorero');
    expect(within(offering).getByText('Pendiente')).toBeDefined();
    expect(tithe.textContent).toContain('1-dic-2026');
    expect(tithe.textContent).toContain('Diezmo');
    expect(tithe.textContent).toContain('$50.000');
    expect(tithe.textContent).toContain('Efectivo');
  });

  it('links the fortnight of a line to its minutes', () => {
    open(history());
    const [, tithe] = within(lines()).getAllByRole('listitem');

    expect(within(tithe).getByRole('link', { name: 'Quincena del 30 de noviembre' }).getAttribute('href')).toBe('/conciliacion/q-nov');
  });

  it('shows the concept only when the entry has one of its own', () => {
    open(history());
    const [offering, tithe] = within(lines()).getAllByRole('listitem');

    expect(offering.textContent).toContain('Para el techo');
    expect(tithe.textContent).not.toContain('Diezmo ·');
    expect(within(tithe).queryByText('Diezmo', { selector: 'p' })).toBeNull();
  });

  it('shows a reversed line once, marked, with the fortnight of its reversal', () => {
    const base = history();
    open(
      history({
        page: { total: 1, nextCursor: null, rows: [{ ...base.page.rows[1], reversal: { reconciliationId: 'q-dic' } }] },
        totals: { tithes: 0n, offerings: 0n, total: 0n },
      }),
    );
    const [line] = within(lines()).getAllByRole('listitem');

    expect(within(line).getByText('Anulado')).toBeDefined();
    expect(line.textContent).toContain('Anulado en la');
    expect(within(line).getByRole('link', { name: 'quincena del 15 de diciembre' }).getAttribute('href')).toBe('/conciliacion/q-dic');
    expect(within(line).getByText('$50.000').className).toContain('line-through');
  });

  it('says a reversal is pending to reconcile while no reconciliation took it', () => {
    const base = history();
    open(history({ page: { total: 1, nextCursor: null, rows: [{ ...base.page.rows[1], reversal: { reconciliationId: null } }] } }));

    expect(screen.getAllByText('Anulado · pendiente de conciliar').length).toBeGreaterThan(0);
  });
});

describe('Historial del miembro: los totales (#363)', () => {
  it('shows the tithes, the offerings and the total at the end', () => {
    open(history());
    const totals = screen.getByRole('group', { name: 'Totales' });

    expect(within(totals).getByText('Diezmos').nextElementSibling?.textContent).toBe('$50.000');
    expect(within(totals).getByText('Ofrendas').nextElementSibling?.textContent).toBe('$20.000');
    expect(within(totals).getByText('Total').nextElementSibling?.textContent).toBe('$70.000');
  });
});

describe('Historial del miembro: sin nada registrado (#363)', () => {
  it('says there is nothing yet, without lines or totals', () => {
    open(history({ page: { total: 0, nextCursor: null, rows: [] }, recorded: 0, totals: { tithes: 0n, offerings: 0n, total: 0n } }));

    expect(screen.getByText('Todavía no hay diezmos ni ofrendas con el nombre de Ana Prueba.')).toBeDefined();
    expect(screen.queryByRole('list', { name: 'Diezmos y ofrendas' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Totales' })).toBeNull();
  });
});

const rowOf = (id: string, date: string, over: Partial<MemberHistoryPage['page']['rows'][number]> = {}) => ({
  id,
  date,
  kind: 'TITHE' as const,
  amount: 1_000_000n,
  accountId: 'efectivo',
  reconciliationId: null,
  concept: null,
  reversal: null,
  ...over,
});

const settle = () => act(async () => {});

const year = () => screen.getByRole('combobox', { name: 'Año' }) as HTMLSelectElement;
const month = () => screen.getByRole('combobox', { name: 'Mes' }) as HTMLSelectElement;

describe('Historial del miembro: año y mes (#364)', () => {
  beforeEach(() => {
    page.mockReset();
  });

  it('offers the years of the member and «Todos», and the months from enero to diciembre', () => {
    open(history({ years: [2026, 2025] }));

    expect(within(year()).getAllByRole('option').map((option) => option.textContent)).toEqual(['2026', '2025', 'Todos']);
    expect(year().value).toBe('2026');
    expect(within(month()).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Todos',
      'Enero',
      'Febrero',
      'Marzo',
      'Abril',
      'Mayo',
      'Junio',
      'Julio',
      'Agosto',
      'Septiembre',
      'Octubre',
      'Noviembre',
      'Diciembre',
    ]);
    expect(month().value).toBe('todos');
  });

  it('shows the month and the year the server used', () => {
    open(history({ period: { year: 2025, month: 11 }, years: [2026, 2025] }));

    expect(year().value).toBe('2025');
    expect(month().value).toBe('11');
  });

  it('does not offer the filter to a member with nothing registered', () => {
    open(history({ page: { total: 0, nextCursor: null, rows: [] }, recorded: 0 }));

    expect(screen.queryByRole('combobox', { name: 'Año' })).toBeNull();
  });

  it('asks the server for the month, writes it in the address and keeps the way back', async () => {
    address.query = 'buscar=ana&estado=activos';
    page.mockResolvedValue(history({ period: { year: 2026, month: 11 }, query: 'mes=11' }));
    open(history(), { backQuery: 'buscar=ana&estado=activos' });

    fireEvent.change(month(), { target: { value: '11' } });
    await settle();

    expect(page).toHaveBeenCalledWith('m-1', { query: 'mes=11' });
    expect(address.query).toBe('buscar=ana&estado=activos&mes=11');
  });

  it('asks for every year and turns the month off with «Todos»', async () => {
    page.mockResolvedValue(history({ period: { year: 'ALL' }, query: 'anio=todos' }));
    open(history({ period: { year: 2026, month: 11 }, query: 'mes=11' }));
    address.query = 'mes=11';

    fireEvent.change(year(), { target: { value: 'todos' } });
    await settle();

    expect(page).toHaveBeenCalledWith('m-1', { query: 'anio=todos' });
    expect(month().disabled).toBe(true);
    expect(month().value).toBe('todos');
  });

  it('keeps the month when the year changes', async () => {
    address.query = 'mes=11';
    page.mockResolvedValue(history({ period: { year: 2025, month: 11 }, query: 'anio=2025&mes=11' }));
    open(history({ period: { year: 2026, month: 11 }, query: 'mes=11', years: [2026, 2025] }));

    fireEvent.change(year(), { target: { value: '2025' } });
    await settle();

    expect(page).toHaveBeenCalledWith('m-1', { query: 'anio=2025&mes=11' });
  });

  it('dims the lines while the filtered ones arrive and shows the new totals when they do', async () => {
    let arrive: (value: MemberHistoryPage) => void = () => {};
    page.mockReturnValue(new Promise((resolve) => (arrive = resolve)));
    open(history());

    fireEvent.change(month(), { target: { value: '11' } });
    await settle();

    expect(screen.getByRole('region', { name: 'Diezmos y ofrendas' }).getAttribute('aria-busy')).toBe('true');
    expect(screen.getByRole('group', { name: 'Totales' }).textContent).toContain('$70.000');

    await act(async () => {
      arrive(
        history({
          page: { total: 1, nextCursor: null, rows: [rowOf('n1', '2026-11-15')] },
          totals: { tithes: 1_000_000n, offerings: 0n, total: 1_000_000n },
          period: { year: 2026, month: 11 },
          query: 'mes=11',
        }),
      );
    });

    expect(screen.getByRole('region', { name: 'Diezmos y ofrendas' }).getAttribute('aria-busy')).toBe('false');
    expect(screen.getByRole('group', { name: 'Totales' }).textContent).toContain('$10.000');
    expect(screen.getByRole('heading', { name: 'Totales de noviembre de 2026' })).toBeDefined();
  });

  it('says in the totals that they count what the filter lets see, even when only 30 lines show', () => {
    const rows = Array.from({ length: 30 }, (_, index) => rowOf(`t${index}`, '2026-11-15'));
    open(history({ page: { total: 65, nextCursor: 'cursor', rows }, period: { year: 2026, month: 11 } }));

    expect(screen.getByText(/De las 65 líneas de noviembre de 2026, no solo de las 30 que se ven/)).toBeDefined();
  });
});

describe('Historial del miembro: «Cargar más» (#364)', () => {
  beforeEach(() => {
    page.mockReset();
  });

  const thirty = Array.from({ length: 30 }, (_, index) => rowOf(`a${String(index).padStart(2, '0')}`, '2026-11-15'));

  it('shows how many lines it shows of how many, and the button', () => {
    open(history({ page: { total: 65, nextCursor: 'cursor', rows: thirty } }));

    expect(screen.getByText('30 de 65 líneas')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Cargar más' })).toBeDefined();
  });

  it('asks for the next lines from the cursor and adds them to the ones shown', async () => {
    const next = Array.from({ length: 5 }, (_, index) => rowOf(`b${index}`, '2026-10-01'));
    page.mockResolvedValue(history({ page: { total: 35, nextCursor: null, rows: next } }));
    open(history({ page: { total: 35, nextCursor: 'cursor', rows: thirty } }));

    fireEvent.click(screen.getByRole('button', { name: 'Cargar más' }));
    await settle();

    expect(page).toHaveBeenCalledWith('m-1', { query: '', after: 'cursor' });
    expect(within(lines()).getAllByRole('listitem')).toHaveLength(35);
    expect(screen.queryByRole('button', { name: 'Cargar más' })).toBeNull();
    expect(screen.getByText('35 líneas. No hay más.')).toBeDefined();
  });

  it('asks again from the top for everything it had when the audit log moved', async () => {
    const all = Array.from({ length: 60 }, (_, index) => rowOf(`c${index}`, '2026-11-15'));
    page
      .mockResolvedValueOnce(history({ page: { total: 65, nextCursor: 'cursor-2', rows: thirty }, revision: 9 }))
      .mockResolvedValueOnce(history({ page: { total: 65, nextCursor: 'cursor-3', rows: all }, revision: 9 }));
    open(history({ page: { total: 65, nextCursor: 'cursor', rows: thirty }, revision: 8 }));

    fireEvent.click(screen.getByRole('button', { name: 'Cargar más' }));
    await settle();

    expect(page).toHaveBeenLastCalledWith('m-1', { query: '', size: 60 });
    expect(within(lines()).getAllByRole('listitem')).toHaveLength(60);
  });
});

describe('Historial del miembro: el filtro sin movimientos (#364)', () => {
  beforeEach(() => {
    page.mockReset();
  });

  const empty = (period: MemberHistoryPage['period']) =>
    history({
      page: { total: 0, nextCursor: null, rows: [] },
      totals: { tithes: 0n, offerings: 0n, total: 0n },
      period,
      years: [2026, 2025],
      recorded: 2,
    });

  it('says which period has nothing, keeps the filter and shows the totals in $0', () => {
    open(empty({ year: 2026, month: 11 }));

    expect(screen.getByText('No hay diezmos ni ofrendas en noviembre de 2026.')).toBeDefined();
    expect(screen.queryByText('Todavía no hay diezmos ni ofrendas con el nombre de Ana Prueba.')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Diezmos y ofrendas' })).toBeNull();
    const totals = screen.getByRole('group', { name: 'Totales' });
    expect(within(totals).getByText('Total').nextElementSibling?.textContent).toBe('$0');
    expect(year()).toBeDefined();
  });

  it('offers to see the whole year when a month is chosen', async () => {
    page.mockResolvedValue(history());
    open(empty({ year: 2025, month: 11 }));
    address.query = 'anio=2025&mes=11';

    fireEvent.click(screen.getByRole('button', { name: 'Ver todo el año' }));
    await settle();

    expect(page).toHaveBeenCalledWith('m-1', { query: 'anio=2025' });
    expect(screen.queryByRole('button', { name: 'Ver todos los años' })).toBeNull();
  });

  it('offers to see every year when the whole year has nothing', async () => {
    page.mockResolvedValue(history());
    open(empty({ year: 2026 }));

    expect(screen.queryByRole('button', { name: 'Ver todo el año' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ver todos los años' }));
    await settle();

    expect(page).toHaveBeenCalledWith('m-1', { query: 'anio=todos' });
  });
});

describe('Historial del miembro: cuando no carga (#364)', () => {
  beforeEach(() => {
    page.mockReset();
  });

  it('says it could not load, keeps the filter and tries again', async () => {
    page.mockRejectedValueOnce(new Error('sin red')).mockResolvedValueOnce(history());
    open(history());

    fireEvent.change(month(), { target: { value: '11' } });
    await settle();

    expect(screen.getByText('No pudimos cargar el historial')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));
    await settle();

    expect(screen.queryByText('No pudimos cargar el historial')).toBeNull();
    expect(screen.getByRole('group', { name: 'Totales' })).toBeDefined();
  });
});

describe('Historial del miembro: después de editar (#364)', () => {
  beforeEach(() => {
    page.mockReset();
  });

  it('asks the server again for the same lines instead of refreshing the page', async () => {
    page.mockResolvedValue(history({ member: { ...history().member, name: 'Ana Prueba Mora' } }));
    actions.update.mockResolvedValue({ error: null, done: 1, savedId: 'm-1' });
    open(history());

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    const dialog = screen.getByRole('dialog', { name: 'Editar miembro' });
    fireEvent.change(within(dialog).getByLabelText('Nombre como va en el libro'), { target: { value: 'Ana Prueba Mora' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));
    await settle();
    await settle();

    expect(page).toHaveBeenCalledWith('m-1', { query: '', size: 2 });
  });
});

describe('Historial del miembro: reclamo en trámite (#376)', () => {
  const marked = () => history({ member: { ...history().member, claimSince: '2026-12-12' } });
  const BAND = /Reclamo en trámite desde el 12 de diciembre de 2026/;
  const CLEAR = 'Quitar la marca: ya se resolvió';

  it('shows the band with the date and the button to clear it', () => {
    open(marked());

    expect(screen.getByText(BAND)).toBeTruthy();
    expect(screen.getByRole('button', { name: CLEAR })).toBeTruthy();
  });

  it('shows the pastor the band and no button', () => {
    open(marked(), { canWrite: false });

    expect(screen.getByText(BAND)).toBeTruthy();
    expect(screen.queryByRole('button', { name: CLEAR })).toBeNull();
  });

  it('shows no band without a mark, or while the flag is off', () => {
    open(history());
    expect(screen.queryByText(/Reclamo en trámite/)).toBeNull();
    cleanup();

    open(marked(), { claims: false });
    expect(screen.queryByText(/Reclamo en trámite/)).toBeNull();
    expect(screen.queryByRole('button', { name: CLEAR })).toBeNull();
  });

  it('clears the mark from the band, and says that it stays in the log', async () => {
    const change = vi.fn(async () => ({ error: null, done: 1 }));
    page.mockResolvedValue(history());
    open(marked(), { change });

    fireEvent.click(screen.getByRole('button', { name: CLEAR }));

    await vi.waitFor(() => expect(change).toHaveBeenCalledTimes(1));
    const sent = (change.mock.calls[0] as unknown as [unknown, FormData])[1];
    expect(sent.get('operation')).toBe('clear-claim');
    expect(sent.get('memberId')).toBe('m-1');
    expect(await screen.findByText('Se quitó la marca. Queda en la bitácora.')).toBeTruthy();
  });

  it('says why when the mark could not be cleared', async () => {
    const change = vi.fn(async () => ({ error: 'No se pudo quitar la marca.', done: 0 }));
    open(marked(), { change });

    fireEvent.click(screen.getByRole('button', { name: CLEAR }));

    expect((await screen.findByRole('alert')).textContent).toContain('No se pudo quitar la marca.');
  });
});
