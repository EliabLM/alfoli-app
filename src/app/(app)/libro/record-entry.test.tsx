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

const FUNDS = [
  { id: 'f-gn', name: 'General', kind: 'GENERAL' as const },
  { id: 'f-pt', name: 'Protemplo', kind: 'REGULAR' as const },
];

function open(transferWith?: string, recordTithe = false) {
  render(
    <RecordEntryProvider
      funds={FUNDS}
      accounts={ACCOUNTS}
      ministries={[]}
      lineItems={[]}
      members={[]}
      today="2026-12-09"
      incomeDate="2026-11-30"
      titheTotals={{ fortnight: { total: 0n, envelopes: 0n, transfers: 0n, reversals: 0n }, previous: { balance: 0n, closed: null } }}
      reloading={{ status: 'ready', retry: vi.fn() }}
      onSaved={vi.fn()}
      transferWith={transferWith}
      recordTithe={recordTithe}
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

describe('«Registrar diezmo» from the home page (issue 182)', () => {
  const fund = () =>
    within(screen.getByRole('group', { name: 'Fondo' }))
      .getAllByRole<HTMLInputElement>('radio')
      .filter((radio) => radio.checked)
      .map((radio) => radio.labels?.[0]?.textContent);
  const hidden = (name: string) => document.querySelector<HTMLInputElement>(`input[type="hidden"][name="${name}"]`)?.value;

  it('opens on a tithe of the fund General', () => {
    open(undefined, true);

    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(fund()).toEqual(['Diezmo']);
    expect([hidden('fundId'), hidden('incomeClass')]).toEqual(['f-gn', 'TITHE']);
    expect(screen.getByRole('checkbox', { name: 'Anónimo' })).toBeTruthy();
  });

  it('stays closed when it is not asked for', () => {
    open();

    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
