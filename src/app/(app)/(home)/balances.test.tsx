import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Balances } from '@/domain/home';
import { unsentFigures } from '@/domain/unsent';
import { BalancesBlock } from './balances';

afterEach(cleanup);

const BALANCES: Balances = {
  general: {
    total: 330_550_000n,
    byAccount: [
      { accountId: 'a-ef', name: 'Efectivo', balance: 166_400_000n },
      { accountId: 'a-ne', name: 'Nequi del tesorero', balance: 124_150_000n },
      { accountId: 'a-np', name: 'Nequi del pastor', balance: 40_000_000n },
    ],
  },
  funds: [
    { id: 'f-dd', name: 'Diezmo de diezmos', balance: 64_400_000n },
    { id: 'f-ni', name: 'Gabinete infantil', balance: 46_800_000n },
    { id: 'f-mi', name: 'Misiones', balance: 0n },
  ],
  openingNote: null,
};

function show(balances: Partial<Balances> = {}) {
  render(<BalancesBlock balances={{ ...BALANCES, ...balances }} />);
  return screen.getByRole('region', { name: 'Saldos' });
}

describe('Saldos (issue 183)', () => {
  it('shows the General with what each account holds, and opens the Libro', () => {
    const block = show();

    const general = within(block).getByRole('link', { name: 'Fondo General $3.305.500. Abrir el libro' });
    expect(general.getAttribute('href')).toBe('/libro');
    const accounts = within(general)
      .getAllByRole('definition')
      .map((figure) => [figure.previousElementSibling?.textContent, figure.textContent]);
    expect(accounts).toEqual([
      ['Efectivo', '$1.664.000'],
      ['Nequi del tesorero', '$1.241.500'],
      ['Nequi del pastor', '$400.000'],
    ]);
  });

  it('reads the accounts to a screen reader too, though the link has its own name', () => {
    const general = within(show()).getByRole('link', { name: /Abrir el libro$/ });

    const described = document.getElementById(general.getAttribute('aria-describedby') ?? '');
    expect(described?.textContent).toContain('Nequi del tesorero');
  });

  it('shows each set-aside fund with its balance, also at zero, and opens it', () => {
    const funds = within(within(show()).getByRole('list'))
      .getAllByRole('link')
      .map((link) => [link.textContent, link.getAttribute('href')]);

    expect(funds).toEqual([
      ['Diezmo de diezmos$644.000', '/fondos/f-dd'],
      ['Gabinete infantil$468.000', '/fondos/f-ni'],
      ['Misiones$0', '/fondos/f-mi'],
    ]);
  });

  it('links to the screen Fondos', () => {
    expect(within(show()).getByRole('link', { name: 'Ver fondos' }).getAttribute('href')).toBe('/fondos');
  });

  it('tells a new church that these are its opening balances', () => {
    expect(within(show({ openingNote: 'Con los saldos iniciales que cargó.' })).getByText('Con los saldos iniciales que cargó.')).toBeTruthy();
    cleanup();
    expect(within(show()).queryByText('Con los saldos iniciales que cargó.')).toBeNull();
  });

  it('without a set-aside fund, leaves no empty list', () => {
    expect(within(show({ funds: [] })).queryByRole('list')).toBeNull();
  });

  it('shows a balance below zero with its sign', () => {
    const block = show({ funds: [{ id: 'f-mi', name: 'Misiones', balance: -2_000_000n }] });

    expect(within(within(block).getByRole('list')).getByText('−$20.000').className).toContain('text-destructive');
  });
});

describe('Saldos con lo Sin enviar (issue 438)', () => {
  const entry = {
    id: 'e-1',
    type: 'INCOME' as const,
    date: '2026-12-20',
    concept: 'Ofrenda',
    amount: 49_400_000n,
    fundId: 'f-gn',
    incomeClass: 'OFFERING' as const,
    accountId: 'a-ef',
    toAccountId: null,
    toFundId: null,
    memberId: null,
    ministryId: null,
    lineItemId: null,
    relatedParty: false,
    recordedAt: new Date('2026-12-20T15:00:00Z'),
    reconciliationId: null,
  };

  it('says how much of the General total and of the account is unsent', () => {
    render(<BalancesBlock balances={BALANCES} unsent={unsentFigures([entry])} />);
    const block = screen.getByRole('region', { name: 'Saldos' });

    expect(within(block).getByText('Incluye +$494.000 sin enviar')).toBeTruthy();
    expect(within(block).getByText('+$494.000 sin enviar')).toBeTruthy();
  });

  it('says how much of a fund is unsent as an outflow', () => {
    const outflow = { id: 'o-1', fundId: 'f-ni', date: '2026-12-20', concept: 'Pintura', amount: 9_000_000n, recordedAt: new Date('2026-12-20T15:00:00Z') };
    render(<BalancesBlock balances={BALANCES} unsent={unsentFigures([], [outflow])} />);

    expect(within(screen.getByRole('link', { name: /Gabinete infantil/ })).getByText('−$90.000 sin enviar')).toBeTruthy();
  });

  it('says nothing when nothing is unsent', () => {
    render(<BalancesBlock balances={BALANCES} />);

    expect(screen.queryByText(/sin enviar/)).toBeNull();
  });
});
