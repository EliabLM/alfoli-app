import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RealMoneySection } from './real-money-section';

// The section's forms call server actions, which a component test cannot load.
vi.mock('./actions', () => ({ noteRealMoneyAction: vi.fn() }));
vi.mock('../libro/entry-form', () => ({ AmountField: ({ label }: { label: string }) => <input aria-label={label} /> }));

afterEach(cleanup);

const line = (accountId: string, name: string, extra: object = {}) => ({
  accountId,
  name,
  kind: 'REGULAR',
  active: true,
  expected: 10_000_000n,
  real: null,
  difference: null,
  note: null,
  ...extra,
});

const differences = [
  line('a-ef', 'Efectivo', { kind: 'CASH', real: 10_000_000n, difference: 0n }),
  line('a-nt', 'Nequi del tesorero', { real: 9_000_000n, difference: -1_000_000n, note: 'Falta un recibo' }),
  line('a-old', 'Cuenta vieja', { active: false }),
] as unknown as Parameters<typeof RealMoneySection>[0]['differences'];

const show = (canWrite: boolean) =>
  render(
    <RealMoneySection
      reconciliationId="r1"
      differences={differences}
      canWrite={canWrite}
      reloading={{ status: 'ready', retry: () => {} }}
      onSaved={() => {}}
    />,
  );
const account = (name: RegExp) => within(screen.getByRole('group', { name }));

describe('the real money by account (spec 155)', () => {
  it('has a group per account, with the summary and why a deactivated one is there', () => {
    show(true);

    expect(screen.getByText('3 cuentas · 1 cuadra · 1 con diferencia · 1 sin anotar')).toBeTruthy();
    expect(screen.getByText('El efectivo contado del conteo se compara solo con Efectivo.')).toBeTruthy();
    expect(account(/^Efectivo/).getByRole('textbox', { name: 'Efectivo que tienen los pastores' })).toBeTruthy();
    expect(account(/^Nequi del tesorero/).getByRole('textbox', { name: 'Saldo de Nequi del tesorero' })).toBeTruthy();
    expect(account(/^Cuenta vieja/).getByText('Desactivada con saldo')).toBeTruthy();
    expect(account(/^Cuenta vieja/).getByText('Está desactivada pero tiene saldo; por eso aparece aquí.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Guardar' })).toHaveLength(3);
  });

  it('shows the pastor every figure and note, without forms', () => {
    show(false);

    expect(account(/^Nequi del tesorero/).getByText('$90.000')).toBeTruthy();
    expect(account(/^Nequi del tesorero/).getByText('Falta un recibo')).toBeTruthy();
    expect(account(/^Nequi del tesorero/).getByTestId('difference').textContent).toBe('Falta $10.000');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
