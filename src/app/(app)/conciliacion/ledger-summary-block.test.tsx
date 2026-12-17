import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MoneyAccount } from '@/domain/accounts';
import type { Fund } from '@/domain/funds';
import type { Entry } from '@/domain/ledger';
import { ledgerSummary } from '@/domain/ledger-summary';
import type { LoadStatus } from '../use-reloadable';
import { LedgerSummaryBlock } from './ledger-summary-block';

afterEach(cleanup);

const funds: Fund[] = [{ id: 'f-gn', name: 'General', kind: 'GENERAL', active: true, restricted: false }];
const accounts: MoneyAccount[] = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true },
  { id: 'a-nt', name: 'Nequi del tesorero', kind: 'REGULAR', active: true },
];

const entry = (id: string, extra: Partial<Entry> = {}): Entry => ({
  id,
  type: 'INCOME',
  date: '2026-12-15',
  concept: 'Diezmo',
  amount: 30_000_000n,
  fundId: 'f-gn',
  incomeClass: 'TITHE',
  accountId: 'a-ef',
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date('2026-12-15T15:00:00Z'),
  reconciliationId: null,
  ...extra,
});

const TITHES = [
  entry('e-1', { memberId: 'm-1' }),
  entry('e-2', { anonymous: true, concept: 'Diezmo anónimo', amount: 5_000_000n }),
  entry('e-3', { accountId: 'a-nt', amount: 12_000_000n, memberId: 'm-1' }),
];
const OTHERS = [
  entry('e-4', { type: 'ACCOUNT_TRANSFER', incomeClass: null, concept: 'Traslado entre cuentas', amount: 20_000_000n, toAccountId: 'a-nt' }),
  entry('e-5', { type: 'REVERSAL', reversedType: 'INCOME', reversesId: 'e-0', concept: 'Anulación: Diezmo', amount: 3_000_000n, memberId: 'm-1' }),
];

function show(entries: Entry[], { canWrite = true, status = 'ready' as LoadStatus, retry = () => {} } = {}) {
  render(
    <LedgerSummaryBlock
      summary={ledgerSummary(funds, [{ id: 'm-1', name: 'Marta Inventada', type: 'PERSON', active: true }], entries, accounts)}
      canWrite={canWrite}
      reloading={{ status, retry }}
    />,
  );
  return within(screen.getByRole('region', { name: 'Lo que trae el libro' }));
}

const texts = (items: HTMLElement[]) => items.map((item) => item.textContent);

describe('the rows of «Lo que trae el libro»', () => {
  it('come closed, each one with how many entries and how much, in the order of the issue', () => {
    const block = show(TITHES);

    expect(texts(block.getAllByRole('listitem'))).toEqual([
      'Diezmos en efectivo2 movimientos$350.000',
      'Diezmos en transferencia1 movimiento$120.000',
      'Diezmo total3 movimientos$470.000',
      'Ofrendas en efectivo0 movimientos$0',
      'Ofrendas en transferencia0 movimientos$0',
      'Ofrenda total0 movimientos$0',
      'Gastos0 movimientos$0',
    ]);
    expect(block.queryByText('Marta Inventada')).toBeNull();
  });

  it('only the rows with entries can be opened; the totals repeat them, so they cannot', () => {
    const block = show(TITHES);

    expect(texts(block.getAllByRole('button'))).toEqual(['Diezmos en efectivo2 movimientos$350.000', 'Diezmos en transferencia1 movimiento$120.000']);
  });

  it('show «Otros» only when there is something in it', () => {
    expect(show(TITHES).queryByText('Otros')).toBeNull();
    cleanup();

    expect(show(OTHERS).getByRole('button', { name: /^Otros/ }).textContent).toBe('Otros2 movimientos−$30.000');
  });
});

describe('opening a row', () => {
  it('shows the date, the member or the concept, the account and the amount of each entry, and closes again', () => {
    const block = show(TITHES);
    const row = block.getByRole('button', { name: /^Diezmos en efectivo/ });
    expect(row.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(row);

    expect(row.getAttribute('aria-expanded')).toBe('true');
    const detail = block.getByRole('list', { name: 'Diezmos en efectivo' });
    expect(row.getAttribute('aria-controls')).toBe(detail.id);
    expect(texts(within(detail).getAllByRole('listitem'))).toEqual([
      'Marta Inventada15-dic-2026 · Efectivo$300.000',
      'Diezmo anónimo15-dic-2026 · Efectivo$50.000',
    ]);

    fireEvent.click(row);

    expect(row.getAttribute('aria-expanded')).toBe('false');
    expect(block.queryByRole('list', { name: 'Diezmos en efectivo' })).toBeNull();
  });

  it('names an offering with its member after its concept, and a tithe by the member alone (issue 360)', () => {
    const block = show([
      entry('e-6', { incomeClass: 'OFFERING', concept: 'Ofrenda', memberId: 'm-1', amount: 8_000_000n }),
      entry('e-7', { incomeClass: 'OFFERING', concept: 'Ofrenda', amount: 4_000_000n }),
      entry('e-8', { memberId: 'm-1' }),
    ]);

    fireEvent.click(block.getByRole('button', { name: /^Ofrendas en efectivo/ }));
    expect(texts(within(block.getByRole('list', { name: 'Ofrendas en efectivo' })).getAllByRole('listitem'))).toEqual([
      'Ofrenda · Marta Inventada15-dic-2026 · Efectivo$80.000',
      'Ofrenda15-dic-2026 · Efectivo$40.000',
    ]);
    fireEvent.click(block.getByRole('button', { name: /^Diezmos en efectivo/ }));
    expect(texts(within(block.getByRole('list', { name: 'Diezmos en efectivo' })).getAllByRole('listitem'))).toEqual([
      'Marta Inventada15-dic-2026 · Efectivo$300.000',
    ]);
  });

  it('leaves the other rows as they were', () => {
    const block = show(TITHES);

    fireEvent.click(block.getByRole('button', { name: /^Diezmos en efectivo/ }));
    fireEvent.click(block.getByRole('button', { name: /^Diezmos en transferencia/ }));

    expect(block.getByRole('list', { name: 'Diezmos en efectivo' })).toBeTruthy();
    expect(block.getByRole('list', { name: 'Diezmos en transferencia' })).toBeTruthy();
  });

  it('takes the treasurer to each entry in the book, and back to the reconciliation', () => {
    const block = show(TITHES);

    fireEvent.click(block.getByRole('button', { name: /^Diezmos en efectivo/ }));

    expect(block.getByRole('link', { name: 'Abrir en el libro: Marta Inventada' }).getAttribute('href')).toBe('/libro/e-1/editar?volver=conciliacion');
  });

  it('in «Otros», a transfer says what it moved and that it adds nothing, and a reversal says that it is one', () => {
    const block = show(OTHERS);

    fireEvent.click(block.getByRole('button', { name: /^Otros/ }));

    expect(texts(within(block.getByRole('list', { name: 'Otros' })).getAllByRole('listitem'))).toEqual([
      'Traslado entre cuentas15-dic-2026 · Efectivo → Nequi del tesorero$200.000',
      'Anulación: Diezmo · Marta Inventada15-dic-2026 · Efectivo−$30.000',
    ]);
    expect(block.getByText('Un traslado no cambia el total: la plata solo pasa de un lugar a otro.')).toBeTruthy();
  });
});

describe('«Ver en el libro»', () => {
  it('opens the book in another tab, with only what is pending, also for the pastor', () => {
    for (const canWrite of [true, false]) {
      const link = show(TITHES, { canWrite }).getByRole('link', { name: 'Ver en el libro (abre otra pestaña)' });

      expect(link.getAttribute('href')).toBe('/libro?estado=pendiente');
      expect(link.getAttribute('target')).toBe('_blank');
      cleanup();
    }
  });
});

describe('the pastor', () => {
  it('opens a row and reads it, without links to correct', () => {
    const block = show(TITHES, { canWrite: false });

    fireEvent.click(block.getByRole('button', { name: /^Diezmos en efectivo/ }));

    expect(block.getByText('Marta Inventada')).toBeTruthy();
    expect(block.queryByRole('link', { name: /^Abrir en el libro/ })).toBeNull();
  });
});

describe('without the new figures', () => {
  it('does not show the ones of before and offers to try again', () => {
    const retry = vi.fn();
    const block = show(TITHES, { status: 'failed', retry });

    expect(block.queryByText('$350.000')).toBeNull();
    expect(block.getByText('No pudimos cargar lo que trae el libro')).toBeTruthy();
    fireEvent.click(block.getByRole('button', { name: 'Intentar de nuevo' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
