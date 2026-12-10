import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { MinutesControl as Control } from '@/domain/minutes';
import type { AccountDifference } from '@/domain/reconciliation';
import { MinutesControl } from './minutes-control';

afterEach(cleanup);

const pesos = (amount: number) => BigInt(amount) * 100n;

const account = (name: string, book: number, real: number, note: string | null = null): AccountDifference => ({
  accountId: name,
  name,
  kind: name === 'Efectivo' ? 'CASH' : 'REGULAR',
  active: true,
  expected: pesos(book),
  real: pesos(real),
  difference: pesos(real - book),
  note,
});

// Invented figures.
const control: Control = {
  accounts: [
    account('Efectivo', 3_250_000, 3_230_000, 'Se dio vuelto de más'),
    account('Nequi del tesorero', 2_637_500, 2_637_500),
    account('Nequi del pastor', 1_400_000, 1_405_000),
  ],
  countedCash: {
    counted: pesos(1_476_000),
    registered: pesos(1_476_000),
    envelopes: pesos(1_476_000),
    offerings: 0n,
    others: { total: 0n, names: [] },
    reversals: 0n,
    difference: 0n,
    status: 'SQUARE',
  },
};

const region = () => screen.getByRole('region', { name: 'Control' });
const card = (name: string) => within(region()).getByRole('group', { name });

describe('MinutesControl', () => {
  it('reads each account with the book, the real money, the difference and its note', () => {
    render(<MinutesControl control={control} />);

    expect(region().textContent).toContain('Lo que dijo el libro y la plata que había al cerrar.');
    expect(card('Efectivo').textContent).toBe('EfectivoFalta $20.000Según el libro$3.250.000Plata real$3.230.000Nota: Se dio vuelto de más');
    expect(card('Nequi del tesorero').textContent).toBe('Nequi del tesoreroCuadraSegún el libro$2.637.500Plata real$2.637.500');
    expect(card('Nequi del pastor').textContent).toContain('Sobra $5.000');
  });

  it('says what was not noted', () => {
    const unnoted = { ...control.accounts[0], real: null, difference: null, note: null };
    render(<MinutesControl control={{ accounts: [unnoted], countedCash: null }} />);

    expect(card('Efectivo').textContent).toBe('EfectivoSin anotarSegún el libro$3.250.000Plata realSin anotar');
  });

  it('reads the counted cash with its difference', () => {
    render(<MinutesControl control={control} />);

    expect(card('Efectivo contado').textContent).toBe('Efectivo contadoCuadraRegistrado en efectivo$1.476.000Contado en la reunión$1.476.000');
  });

  it('has no counted cash when it was not noted', () => {
    render(<MinutesControl control={{ ...control, countedCash: null }} />);

    expect(within(region()).queryByRole('group', { name: 'Efectivo contado' })).toBeNull();
  });
});
