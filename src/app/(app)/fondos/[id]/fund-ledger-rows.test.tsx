import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FundLedgerRow } from '@/domain/fund-ledger';
import type { FormState } from '../../form-state';
import type { PagesRequest } from '../../use-pages';
import { fundBook } from './fund-book.fixtures';
import { FundLedgerView } from './fund-ledger-view';
import type { FundBook } from './load-fund-book';

vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/fondos/f-dd',
  useSearchParams: () => new URLSearchParams(''),
}));

afterEach(cleanup);

const row = (id: string, date: string, over: Partial<FundLedgerRow> = {}): FundLedgerRow => ({
  id,
  source: 'OUTFLOW',
  type: 'OUTFLOW',
  date,
  concept: `Salida inventada ${id}`,
  amount: 100_000n,
  in: null,
  out: 100_000n,
  balance: 500_000n,
  reconciled: false,
  reversed: false,
  reversible: false,
  reversal: null,
  ...over,
});

function open(initial: FundBook, { canWrite = true, active = true, next = initial } = {}) {
  let done = 0;
  const saved = async (): Promise<FormState> => ({ error: null, done: ++done });
  render(
    <FundLedgerView
      fund={{ id: 'f-dd', name: 'Fondo inventado', active }}
      initial={initial}
      load={async (request: PagesRequest) => (request.after ? next : initial)}
      canWrite={canWrite}
      today="2026-12-12"
      actions={{ record: saved, edit: saved, remove: saved }}
    />,
  );
}

const list = () => within(screen.getByRole('region', { name: 'Movimientos' }));
const headings = () => list().queryAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);
const dayRows = (heading: string) =>
  within(list().getByRole('region', { name: heading }))
    .getAllByRole('listitem')
    .map((item) => item.getAttribute('aria-label'));

describe('the rows of the ledger of a fund (issue 316)', () => {
  it('go grouped under the day they happened, saying which one is today', () => {
    open(fundBook([row('c', '2026-12-12'), row('b', '2026-12-06'), row('a', '2026-12-06')]));

    expect(headings()).toEqual(['Hoy · 12-dic-2026', '6-dic-2026']);
    expect(dayRows('Hoy · 12-dic-2026')).toEqual(['Salida inventada c']);
    expect(dayRows('6-dic-2026')).toEqual(['Salida inventada b', 'Salida inventada a']);
  });

  it('keep one heading for a day split between two pages', async () => {
    const first = fundBook([row('c', '2026-12-07'), row('b', '2026-12-06')], { total: 3, nextCursor: 'c-2' });
    open(first, { next: fundBook([row('a', '2026-12-06')], { total: 3 }) });

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Cargar más' })));

    expect(headings()).toEqual(['7-dic-2026', '6-dic-2026']);
    expect(dayRows('6-dic-2026')).toEqual(['Salida inventada b', 'Salida inventada a']);
  });
});
