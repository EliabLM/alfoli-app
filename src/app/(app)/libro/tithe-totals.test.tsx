import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { TitheTotals } from '@/domain/tithe-of-tithes';
import { TitheTotalsCard } from './tithe-totals';

afterEach(cleanup);

const totals = (closed: TitheTotals['previous']['closed']): TitheTotals => ({
  fortnight: { total: 0n, envelopes: 0n, transfers: 0n, reversals: 0n },
  previous: { balance: 5_000_000n, closed },
});

describe('the previous balance of the tithes fund (issue 190)', () => {
  it.each([
    ['before the first closing', null, 'En todas las cuentas, saldo inicial'],
    ['after loading the opening balances', { fortnight: '2026-11-30', opening: true }, 'En todas las cuentas, al cargar los saldos iniciales'],
    ['after a closing', { fortnight: '2026-11-30', opening: false }, 'En todas las cuentas, al cerrar la quincena del 30-nov'],
  ])('speaks of the accounts %s', (_, closed, detail) => {
    render(<TitheTotalsCard totals={totals(closed)} />);

    expect(screen.getByText(detail)).toBeTruthy();
  });

  it('is the one of the fund General, where tithes and offerings are (issue 162)', () => {
    render(<TitheTotalsCard totals={totals(null)} />);

    expect(screen.getByText('Saldo anterior del fondo General')).toBeTruthy();
  });
});
