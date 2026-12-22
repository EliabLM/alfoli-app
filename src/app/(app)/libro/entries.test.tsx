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
  fundId: 'f-gn',
  fundName: 'General',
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
    expect(entryDetail(row({}))).toBe('Nequi del pastor');
    expect(entryDetail(moved)).toBe('Nequi del tesorero → Nequi del pastor');
  });

  it('has its column on a desktop', () => {
    render(<EntriesTable rows={[row({}), moved]} canWrite={false} />);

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

    render(<EntriesTable rows={[moved]} canWrite={false} accountId="a-np" />);
    const [, transfer] = screen.getAllByRole('row');
    const cells = within(transfer).getAllByRole('cell').map((cell) => cell.textContent);
    expect(cells.slice(4, 6)).toEqual(['$200.000', '']);
  });
});

describe('the book of the fund General (issue 173)', () => {
  const toTithes = row({
    id: 'e3',
    type: 'FUND_TRANSFER',
    concept: 'Traslado al Diezmo de diezmos',
    toFundId: 'f-dd',
    accountId: 'a-ef',
    accountName: 'Efectivo',
    amount: 10_000_000n,
    transfer: { toFundName: 'Diezmo de diezmos', toAccountId: null, toAccountName: null },
    expense: 10_000_000n,
    net: -10_000_000n,
    balance: 40_000_000n,
  });

  it('has no column of the fund on a desktop', () => {
    render(<EntriesTable rows={[row({})]} canWrite={false} />);

    const [header] = screen.getAllByRole('row');
    expect(within(header).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Fecha',
      'Concepto',
      'Cuenta',
      'Estado',
      'Ingreso',
      'Gasto',
      'Saldo',
    ]);
  });

  it('shows the transfer of the distribution as money that leaves the General, to its fund', () => {
    expect(entryDetail(toTithes)).toBe('General → Diezmo de diezmos · Efectivo');

    render(<EntriesTable rows={[toTithes]} canWrite={false} />);
    const [, transfer] = screen.getAllByRole('row');
    const cells = within(transfer).getAllByRole('cell').map((cell) => cell.textContent);
    expect(cells.slice(4)).toEqual(['', '$100.000', '$400.000']);
    expect(within(transfer).queryByText(/^Traslado de/)).toBeNull();
    cleanup();

    render(<EntriesByDay days={[{ date: '2026-12-05', rows: [toTithes] }]} today="2026-12-09" canWrite={false} />);
    expect(screen.getByText('−$100.000')).toBeTruthy();
  });
});

describe('what is unsent in the book (issue 437)', () => {
  const unsent = row({ id: 'u1', type: 'INCOME', concept: 'Ofrenda del culto', income: 41_200_000n, expense: null, net: 41_200_000n, unsent: true });

  it('is marked «Sin enviar» on a phone and does not open to edit', () => {
    render(<EntriesByDay days={[{ date: '2026-12-05', rows: [unsent] }]} today="2026-12-09" canWrite />);

    expect(screen.getAllByText('Sin enviar').length).toBeGreaterThan(0);
    expect(screen.queryByText('Pendiente')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('is marked «Sin enviar» in its state on a desktop, without the link to edit', () => {
    render(<EntriesTable rows={[unsent, row({})]} canWrite />);

    const [, first, second] = screen.getAllByRole('row');
    expect(within(first).getByText('Sin enviar')).toBeTruthy();
    expect(within(first).queryByRole('link')).toBeNull();
    expect(within(second).getByText('Pendiente')).toBeTruthy();
  });
});
