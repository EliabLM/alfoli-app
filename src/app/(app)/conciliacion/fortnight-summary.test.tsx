import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FortnightSummary } from '@/domain/fortnight-summary';
import { FortnightSummaryLines } from './fortnight-summary';

afterEach(cleanup);

const summaryWith = (closed: FortnightSummary['previous']['closed']): FortnightSummary => ({
  tithes: 0n,
  offerings: 0n,
  fortnight: 0n,
  previous: { balance: 60_000_000n, closed },
  total: 60_000_000n,
});

/** Issue 216: the previous balance is the one of the fund General (ADR 0003). */
describe('FortnightSummaryLines: the detail of the Saldo anterior', () => {
  it.each([
    [{ opening: false, fortnight: '2026-11-30' }, 'Fondo General al cerrar la quincena del 30-nov'],
    [{ opening: true, fortnight: '2026-11-30' }, 'Fondo General al cargar los saldos iniciales'],
    [null, 'Fondo General, saldo inicial'],
  ])('%o reads «%s»', (closed, detail) => {
    render(<FortnightSummaryLines summary={summaryWith(closed)} reloading={{ status: 'ready', retry: vi.fn() }} />);
    expect(screen.getByText('Saldo anterior').querySelector('span')?.textContent).toBe(detail);
  });
});
