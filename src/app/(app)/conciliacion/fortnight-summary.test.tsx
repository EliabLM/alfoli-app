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

describe('FortnightSummaryLines: the detail of the Saldo anterior', () => {
  it.each([
    [{ opening: false, title: 'Quincena del 30-nov-2026' }, 'Fondo General al cerrar «Quincena del 30-nov-2026»'],
    [{ opening: true, title: 'Saldos iniciales' }, 'Fondo General al cargar los saldos iniciales'],
    [null, 'Fondo General, saldo inicial'],
  ])('%o reads «%s»', (closed, detail) => {
    render(<FortnightSummaryLines summary={summaryWith(closed)} reloading={{ status: 'ready', retry: vi.fn() }} />);
    expect(screen.getByText('Saldo anterior').querySelector('span')?.textContent).toBe(detail);
  });
});
