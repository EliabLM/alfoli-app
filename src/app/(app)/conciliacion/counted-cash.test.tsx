import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CountedCash } from '@/domain/count';
import { noteCountedCashAction } from './actions';
import { CountedCashBlock } from './counted-cash';

vi.mock('./actions', () => ({ noteCountedCashAction: vi.fn(), noteRealMoneyAction: vi.fn() }));
vi.mock('../libro/actions', () => ({}));
vi.mock('../miembros/actions', () => ({}));

afterEach(cleanup);

const NOTHING: CountedCash = {
  counted: null,
  envelopes: 0n,
  offerings: 0n,
  others: { total: 0n, names: [] },
  reversals: 0n,
  registered: 0n,
  status: 'UNNOTED',
  difference: null,
};

const show = (countedCash: Partial<CountedCash> = {}, onSaved: () => void = () => {}) =>
  render(
    <CountedCashBlock
      reconciliationId="r1"
      countedCash={{ ...NOTHING, ...countedCash }}
      canWrite
      reloading={{ status: 'ready', retry: () => {} }}
      onSaved={onSaved}
    />,
  );

describe('una sola reacción por guardado aceptado (issue 269)', () => {
  it('el efectivo contado avisa una vez por guardado', async () => {
    let done = 0;
    vi.mocked(noteCountedCashAction).mockReset().mockImplementation(async () => ({ error: null, done: ++done }));
    const onSaved = vi.fn();
    show({}, onSaved);

    for (const attempt of [1, 2]) {
      const form = within(screen.getByRole('form', { name: 'Efectivo contado' }));
      fireEvent.change(form.getByLabelText('Billetes contados'), { target: { value: '5000' } });
      fireEvent.click(form.getByRole('button', { name: 'Guardar efectivo contado' }));
      await vi.waitFor(() => expect(onSaved).toHaveBeenCalledTimes(attempt));
      await screen.findByRole('button', { name: 'Guardar efectivo contado' });
      expect(onSaved).toHaveBeenCalledTimes(attempt);
    }
  });
});

describe('what was recorded in cash (issue 335)', () => {
  const lines = () => screen.getAllByRole('term').map((term) => term.textContent);

  it('is envelopes and offerings, with no line for other incomes', () => {
    show({ envelopes: 10_000_000n, offerings: 6_000_000n, registered: 16_000_000n });

    expect(lines()).toEqual(['Sobres', 'Ofrendas en efectivo', 'Registrado en efectivo']);
  });

  it('names the pending incomes of another fund, from before the book was only of the General', () => {
    show({ others: { total: 12_000_000n, names: ['Venta de empanadas · Protemplo'] }, registered: 12_000_000n });

    expect(lines()).toEqual(['Sobres', 'Ofrendas en efectivo', 'Otros ingresos en efectivoVenta de empanadas · Protemplo', 'Registrado en efectivo']);
  });
});
