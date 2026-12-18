import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MemberHistoryPage } from '@/server/treasury';
import { MemberHistoryView } from './member-history-view';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', async (actual) => ({ ...(await actual()), useRouter: () => ({ refresh }) }));

afterEach(cleanup);

const actions = { create: vi.fn(), update: vi.fn(), change: vi.fn(), load: async () => [] };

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

function open(data: MemberHistoryPage, { canWrite = true, backQuery = '' } = {}) {
  render(<MemberHistoryView history={data} backQuery={backQuery} canWrite={canWrite} actions={actions} />);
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
