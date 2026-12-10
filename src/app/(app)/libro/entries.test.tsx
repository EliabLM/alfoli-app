import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LedgerRow } from '@/domain/ledger';
import { EntriesByDay, EntriesTable, entryDetail } from './entries';

vi.mock('next/link', () => ({ default: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => <a href={href} {...props}>{children}</a> }));

afterEach(cleanup);

const row = (over: Partial<LedgerRow>): LedgerRow => ({
  id: 'e1',
  type: 'EXPENSE',
  date: '2026-12-05',
  concept: 'Compra de sillas',
  fundId: 'f1',
  fundName: 'Ofrendas',
  toFundId: null,
  accountId: 'a-np',
  accountName: 'Nequi del pastor',
  ministryId: null,
  ministryName: null,
  lineItemId: null,
  lineItemName: null,
  relatedParty: false,
  amount: 6_000_000n,
  transfer: null,
  income: null,
  expense: 6_000_000n,
  net: -6_000_000n,
  memberId: null,
  memberName: null,
  anonymous: false,
  balance: 0n,
  reconciled: false,
  reversal: null,
  reversed: false,
  reversible: false,
  ...over,
});

const moved = row({
  id: 'e2',
  type: 'ACCOUNT_TRANSFER',
  concept: 'Traslado entre cuentas',
  accountId: 'a-nt',
  accountName: 'Nequi del tesorero',
  amount: 20_000_000n,
  transfer: { toFundName: null, toAccountId: 'a-np', toAccountName: 'Nequi del pastor' },
  expense: null,
  net: 0n,
});

describe('the account of each entry in the book (spec 155, issue 158)', () => {
  it('is said in the detail of a phone, and a transfer goes from one account to the other', () => {
    expect(entryDetail(row({}))).toBe('Ofrendas · Nequi del pastor');
    expect(entryDetail(moved)).toBe('Ofrendas · Nequi del tesorero → Nequi del pastor');
  });

  it('has its column on a desktop', () => {
    render(<EntriesTable rows={[row({}), moved]} canWrite={false} filters={null} />);

    const [header, expense, transfer] = screen.getAllByRole('row');
    expect(within(header).getAllByRole('columnheader').map((cell) => cell.textContent)).toContain('Cuenta');
    expect(within(expense).getByRole('cell', { name: 'Nequi del pastor' })).toBeTruthy();
    expect(within(transfer).getByRole('cell', { name: 'Nequi del tesorero → Nequi del pastor' })).toBeTruthy();
  });

  it('shows a transfer between accounts without sign, unless the book is filtered by one of its accounts', () => {
    const { unmount } = render(<EntriesByDay days={[{ date: '2026-12-05', rows: [moved] }]} today="2026-12-09" canWrite={false} />);
    expect(screen.getByText('$200.000')).toBeTruthy();
    unmount();

    render(<EntriesByDay days={[{ date: '2026-12-05', rows: [moved] }]} today="2026-12-09" canWrite={false} accountId="a-nt" />);
    expect(screen.getByText('−$200.000')).toBeTruthy();
    cleanup();

    render(<EntriesTable rows={[moved]} canWrite={false} filters={null} accountId="a-np" />);
    const [, transfer] = screen.getAllByRole('row');
    // Fecha, Concepto, Fondo, Cuenta, Estado, Ingreso, Gasto, Saldo: it comes into the account filtered.
    const cells = within(transfer).getAllByRole('cell').map((cell) => cell.textContent);
    expect(cells.slice(5, 7)).toEqual(['$200.000', '']);
  });
});
