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

  it('carry the icon of what each movement did', () => {
    open(
      fundBook([
        row('out', '2026-12-05'),
        row('in', '2026-12-04', { source: 'ENTRY', type: 'FUND_TRANSFER', in: 100_000n, out: null }),
        row('undo', '2026-12-03', { source: 'ENTRY', type: 'REVERSAL', in: 100_000n, out: null, reversal: { reason: 'Error' } }),
        row('start', '2026-12-02', { source: 'OPENING', type: 'OPENING_BALANCE', in: 100_000n, out: null }),
      ]),
    );

    const icons = { out: 'arrow-down', in: 'arrow-up', undo: 'undo-2', start: 'wallet' };
    for (const [id, icon] of Object.entries(icons)) {
      expect(list().getByRole('listitem', { name: `Salida inventada ${id}` }).querySelector(`.lucide-${icon}`), id).not.toBeNull();
    }
  });

  it('give their actions a column of their own for the treasurer', () => {
    open(fundBook([row('c', '2026-12-06')]));

    const header = list().getByText('Acciones');
    expect(header.parentElement!.textContent).toBe('FechaConceptoEntraSaleSaldoAcciones');
    const actions = within(list().getByRole('group', { name: 'Acciones de Salida inventada c' }));
    expect(actions.getAllByRole('button').map((button) => button.textContent)).toEqual(['Repetir', 'Corregir', 'Borrar']);
  });

  it('show the pastor the same rows with no column of actions', () => {
    open(fundBook([row('c', '2026-12-06'), row('old', '2026-12-05', { source: 'ENTRY', type: 'EXPENSE', reconciled: true, reversible: true })]), {
      canWrite: false,
    });

    expect(list().getAllByRole('listitem')).toHaveLength(2);
    expect(list().queryByText('Acciones')).toBeNull();
    expect(list().queryByRole('group', { name: /^Acciones de/ })).toBeNull();
    expect(list().queryByRole('link')).toBeNull();
  });

  it('write the amount with its sign next to the concept, and whether it came in or went out under it', () => {
    open(fundBook([row('out', '2026-12-06'), row('in', '2026-12-05', { source: 'ENTRY', type: 'FUND_TRANSFER', in: 300_000n, out: null })]));

    const movement = (id: string) => within(list().getByRole('listitem', { name: `Salida inventada ${id}` }));
    expect(movement('out').getByText('−$1.000')).toBeTruthy();
    expect(movement('out').getByText('Sale', { exact: true })).toBeTruthy();
    expect(movement('out').getByText('Sale $1.000')).toBeTruthy();
    expect(movement('in').getByText('+$3.000')).toBeTruthy();
    expect(movement('in').getByText('Entra', { exact: true })).toBeTruthy();
    expect(movement('in').getByText('Entra $3.000')).toBeTruthy();
  });
});

describe('«Registrar salida» next to the balance of a fund (issue 316)', () => {
  const balance = () => within(screen.getByText('Saldo del fondo').parentElement!.parentElement!);
  const shortcut = () => balance().queryByRole('button', { name: 'Registrar salida' });
  const form = () => screen.getByRole('form', { name: /salida/i });
  const field = (label: string) => within(form()).getByLabelText(label) as HTMLInputElement;
  const rows = () => fundBook([row('c', '2026-12-06')]);

  it('takes the treasurer to the form that records an outflow', () => {
    open(rows());

    fireEvent.click(shortcut()!);

    expect(document.activeElement).toBe(field('Concepto'));
  });

  it('leaves the correction of another outflow, to record a new one', () => {
    open(rows());
    fireEvent.click(screen.getByRole('button', { name: 'Corregir' }));

    fireEvent.click(shortcut()!);

    expect(within(form()).getByRole('heading', { name: 'Registrar salida' })).toBeTruthy();
    expect(field('Concepto').value).toBe('');
  });

  it('keeps what was already written for a new outflow', () => {
    open(rows());
    fireEvent.change(field('Concepto'), { target: { value: 'Ayuda a medias' } });

    fireEvent.click(shortcut()!);

    expect(field('Concepto').value).toBe('Ayuda a medias');
  });

  it('has the form after the rows, so the rows come right under the balance on a phone', () => {
    open(rows());

    const movements = screen.getByRole('region', { name: 'Movimientos' });
    expect(movements.compareDocumentPosition(form()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('is not there for the pastor', () => {
    open(rows(), { canWrite: false });

    expect(shortcut()).toBeNull();
  });

  it('is not there for a deactivated fund', () => {
    open(rows(), { active: false });

    expect(shortcut()).toBeNull();
  });
});
