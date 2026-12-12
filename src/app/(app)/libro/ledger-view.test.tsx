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

function open() {
  const asked: { request: PagesRequest; reply: (value: LedgerBook) => Promise<void> }[] = [];
  const load = (request: PagesRequest) =>
    new Promise<LedgerBook>((resolve) => {
      asked.push({ request, reply: (value) => act(async () => resolve(value)) });
    });
  const initial = book();
  const view = (
    <LedgerView
      churchName="Iglesia de Prueba"
      lastReconciliation="Todavía no hay conciliaciones."
      canWrite={false}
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
