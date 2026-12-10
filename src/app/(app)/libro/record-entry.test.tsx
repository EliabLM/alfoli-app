import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RecordEntryProvider } from './record-entry';

vi.mock('./actions', () => ({
  recordIncomeAction: vi.fn(),
  recordExpenseAction: vi.fn(),
  recordAccountTransferAction: vi.fn(),
  recordFundTransferAction: vi.fn(),
}));

afterEach(cleanup);

const ACCOUNTS = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH' as const, active: true, balance: 5_000_000n },
  { id: 'a-np', name: 'Nequi del pastor', kind: 'REGULAR' as const, active: true, balance: 64_000_000n },
  { id: 'a-nt', name: 'Nequi del tesorero', kind: 'REGULAR' as const, active: true, balance: -6_000_000n },
];

function open(transferWith?: string) {
  render(
    <RecordEntryProvider
      funds={[]}
      accounts={ACCOUNTS}
      ministries={[]}
      lineItems={[]}
      members={[]}
      today="2026-12-09"
      incomeDate="2026-11-30"
      titheTotals={{ previous: 0n, tithes: 0n, total: 0n, proposal: 0n } as never}
      reloading={{ status: 'ready', retry: vi.fn() }}
      onSaved={vi.fn()}
      transferWith={transferWith}
    >
      <p>El libro</p>
    </RecordEntryProvider>,
  );
}

const chosen = (group: string) =>
  within(screen.getByRole('radiogroup', { name: group }))
    .getAllByRole<HTMLInputElement>('radio')
    .filter((radio) => radio.checked)
    .map((radio) => radio.value);

describe('«Trasladar entre cuentas» from the catalog of accounts (issue 160)', () => {
  it('opens with the account that holds money as the origin', () => {
    open('a-np');

    expect(screen.getByRole('dialog', { name: 'Trasladar entre cuentas' })).toBeTruthy();
    expect(chosen('Cuenta de origen')).toEqual(['a-np']);
    expect(chosen('Cuenta de destino')).toEqual([]);
  });

  it('opens with an account below zero as the destination: the money goes to it', () => {
    open('a-nt');

    expect(chosen('Cuenta de destino')).toEqual(['a-nt']);
    expect(chosen('Cuenta de origen')).toEqual([]);
  });

  it.each([undefined, 'otra'])('stays closed without an account of the church (%s)', (id) => {
    open(id);

    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
