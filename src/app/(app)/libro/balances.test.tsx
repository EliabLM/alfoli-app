import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Balances, OverdrawnAccounts } from './balances';

afterEach(cleanup);

const BY_ACCOUNT = [
  { key: 'a-ef', label: 'Efectivo', amount: '$160.000' },
  { key: 'a-nt', label: 'Nequi del tesorero', amount: '$0' },
  { key: 'a-np', label: 'Nequi del pastor', amount: '−$60.000', negative: true },
];

describe('the balances by account (spec 155, issue 158)', () => {
  const renderBalances = (accountId?: string) => {
    const onPickAccount = vi.fn();
    render(<Balances total="$100.000" pending={0} byAccount={BY_ACCOUNT} accountId={accountId} onPickAccount={onPickAccount} />);
    return onPickAccount;
  };
  const section = () => within(screen.getByRole('region', { name: 'Saldos por cuenta' }));

  it('are the balances of the book of the fund General: no tabs and no balances by fund (issue 173)', () => {
    renderBalances();

    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Saldos por fondo' })).toBeNull();
    expect(screen.getByText('Saldo del libro')).toBeTruthy();
    expect(section().getByText('Clic para filtrar')).toBeTruthy();
    expect(section().getByText('$100.000')).toBeTruthy();
  });

  it('shows each account with its balance, the negative one in words too', () => {
    renderBalances();

    expect(section().getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Efectivo$160.000',
      'Nequi del tesorero$0',
      'Nequi del pastor · En negativo−$60.000',
    ]);
  });

  it('filters the book by the account touched, and marks the one filtered', () => {
    const onPickAccount = renderBalances('a-nt');

    expect(section().getByRole('button', { name: /^Nequi del tesorero/ }).getAttribute('aria-pressed')).toBe('true');
    expect(section().getByRole('button', { name: /^Efectivo/ }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(section().getByRole('button', { name: /^Nequi del pastor/ }));
    expect(onPickAccount).toHaveBeenCalledWith('a-np');
  });
});

describe('the accounts below zero (spec 155, issue 158)', () => {
  it('are said in red above the book, all in one line', () => {
    render(
      <OverdrawnAccounts
        accounts={[
          { name: 'Nequi del pastor', amount: '−$60.000' },
          { name: 'Efectivo', amount: '−$1.000' },
        ]}
      />,
    );

    expect(screen.getByRole('alert').textContent).toBe(
      'Saldo en negativo. Nequi del pastor está en −$60.000 · Efectivo está en −$1.000. Revise si registró una salida en la cuenta equivocada.',
    );
  });

  it('say nothing when no account is below zero', () => {
    const { container } = render(<OverdrawnAccounts accounts={[]} />);

    expect(container.textContent).toBe('');
  });
});
