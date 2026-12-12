import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { LedgerFilters } from '@/domain/ledger-filters';
import type { RangeSummary } from '@/domain/range-summary';
import { RangeSummaryCard } from './range-summary';

afterEach(cleanup);

const whole: RangeSummary = { income: 4_290_000_00n, expense: 4_095_000_00n, balances: { before: 7_097_500_00n, after: 7_292_500_00n } };
const november: LedgerFilters = { from: '2026-11-01', to: '2026-11-30' };

const shown = (summary: RangeSummary, filters: LedgerFilters = november, accountName?: string) => {
  render(<RangeSummaryCard summary={summary} filters={filters} accountName={accountName} />);
  const card = within(screen.getByRole('region', { name: 'Resumen del rango' }));
  const texts = (role: 'term' | 'definition') => card.getAllByRole(role).map((item) => item.textContent);
  return { card, terms: texts('term'), figures: texts('definition') };
};

describe('RangeSummaryCard', () => {
  it('with only dates, shows the four figures and says that the transfers to the funds are expense', () => {
    const { card, terms, figures } = shown(whole);

    expect(card.getByRole('heading', { name: '1 al 30 de noviembre de 2026' })).toBeTruthy();
    expect(terms).toEqual(['Saldo antes', 'Ingresos', 'Gastos', 'Saldo al final']);
    expect(figures).toEqual(['$7.097.500', '+$4.290.000', '−$4.095.000', '$7.292.500']);
    expect(card.getByText('Los gastos incluyen los traslados a los fondos.')).toBeTruthy();
  });

  it('writes nothing moved and negative balances without extra signs', () => {
    const { figures } = shown({ income: 0n, expense: 0n, balances: { before: -30_000_00n, after: -30_000_00n } });

    expect(figures).toEqual(['−$30.000', '$0', '$0', '−$30.000']);
  });

  it('without a first date, calls what was there the opening balance', () => {
    const { card, terms } = shown(whole, { to: '2026-11-30' });

    expect(card.getByRole('heading', { name: 'Hasta el 30 de noviembre de 2026' })).toBeTruthy();
    expect(terms[0]).toBe('Saldo inicial');
  });

  it('with an account, names it and says that each line keeps the balance of the whole book', () => {
    const { card } = shown(whole, { ...november, accountId: 'a-nt' }, 'Nequi del tesorero');

    expect(card.getByText('Nequi del tesorero')).toBeTruthy();
    expect(
      card.getByText('Es el resumen de Nequi del tesorero, con sus traslados. El saldo de cada línea sigue siendo el del libro completo.'),
    ).toBeTruthy();
  });

  it('with another filter, shows only income and expense and says why', () => {
    const { card, terms } = shown({ income: 1_000_00n, expense: 0n, balances: null }, { ...november, kinds: ['TITHE'] });

    expect(terms).toEqual(['Ingresos', 'Gastos']);
    expect(card.getByText('Cuenta solo lo filtrado. El saldo antes y al final salen con fechas y cuenta, sin más filtros.')).toBeTruthy();
  });
});
