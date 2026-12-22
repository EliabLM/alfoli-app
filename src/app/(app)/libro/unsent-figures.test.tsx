import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Entry } from '@/domain/ledger';
import { UnsentLedgerFigures } from './unsent-figures';

afterEach(cleanup);

const entry = (type: Entry['type'], amount: bigint, id: string): Entry => ({
  id,
  type,
  date: '2026-12-20',
  concept: 'Movimiento inventado',
  amount,
  fundId: 'f-gn',
  incomeClass: type === 'INCOME' ? 'OFFERING' : null,
  accountId: 'a-ef',
  toAccountId: type === 'ACCOUNT_TRANSFER' ? 'a-ne' : null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date('2026-12-20T15:00:00Z'),
  reconciliationId: null,
});

describe('las marcas con monto del Libro (issue 438)', () => {
  it('say how much of the incomes and how much of the expenses is unsent', () => {
    render(<UnsentLedgerFigures entries={[entry('INCOME', 12_000_000n, 'e1'), entry('INCOME', 37_400_000n, 'e2'), entry('EXPENSE', 3_800_000n, 'e3')]} />);

    expect(screen.getByText('+$494.000 sin enviar')).toBeTruthy();
    expect(screen.getByText('−$38.000 sin enviar')).toBeTruthy();
  });

  it('say nothing of what is not there, and nothing of the transfers', () => {
    render(<UnsentLedgerFigures entries={[entry('EXPENSE', 3_800_000n, 'e3'), entry('ACCOUNT_TRANSFER', 20_000_000n, 'e4')]} />);

    expect(screen.queryByText(/^\+\$/)).toBeNull();
    expect(screen.getByText('−$38.000 sin enviar')).toBeTruthy();
    expect(screen.queryByText(/\$200\.000/)).toBeNull();
  });

  it('are not shown when nothing is unsent', () => {
    const { container } = render(<UnsentLedgerFigures entries={[]} />);

    expect(container.textContent).toBe('');
  });
});
