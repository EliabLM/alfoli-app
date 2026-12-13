import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { noteRealMoneyAction } from './actions';
import { RealMoneySection } from './real-money-section';

vi.mock('./actions', () => ({ noteRealMoneyAction: vi.fn() }));
vi.mock('../libro/entry-form', () => ({
  AmountField: ({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) => (
    <input aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} />
  ),
}));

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

describe('back in the screen, when the saved real money arrives late (issue 280)', () => {
  const cash = (real: bigint | null, note: string | null) =>
    [line('a-ef', 'Efectivo', { kind: 'CASH', real, note })] as unknown as Parameters<typeof RealMoneySection>[0]['differences'];
  const section = (differences: Parameters<typeof RealMoneySection>[0]['differences']) => (
    <RealMoneySection reconciliationId="r1" differences={differences} canWrite reloading={{ status: 'ready', retry: () => {} }} onSaved={() => {}} />
  );
  const amount = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Efectivo que tienen los pastores' });
  const note = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Nota de la diferencia' });

  it('shows the amount and the note saved, while the treasurer has not typed', () => {
    const { rerender } = render(section(cash(null, null)));

    rerender(section(cash(48_000_000n, 'Faltan dos billetes')));

    expect(amount().value).toBe('480.000');
    expect(note().value).toBe('Faltan dos billetes');
  });

  it('keeps what is being typed, and brings the field that was not touched', () => {
    const { rerender } = render(section(cash(null, null)));
    fireEvent.change(amount(), { target: { value: '500000' } });

    rerender(section(cash(48_000_000n, 'Faltan dos billetes')));

    expect(amount().value).toBe('500000');
    expect(note().value).toBe('Faltan dos billetes');
  });

  it('does not let save until what is on screen is confirmed with the server', () => {
    const at = (confirming: boolean) => (
      <RealMoneySection
        reconciliationId="r1"
        differences={cash(null, null)}
        canWrite
        reloading={{ status: 'ready', retry: () => {}, confirming }}
        onSaved={() => {}}
      />
    );
    const { rerender } = render(at(true));
    const button = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Guardar' });
    expect(button().disabled).toBe(true);

    rerender(at(false));
    expect(button().disabled).toBe(false);
  });
});

describe('la plata real sin conexión (issue 281)', () => {
  it('dice que no se guardó y conserva lo escrito', async () => {
    vi.mocked(noteRealMoneyAction).mockRejectedValue(new TypeError('Failed to fetch'));
    show(true);
    const cash = account(/^Efectivo/);
    const amount = cash.getByRole<HTMLInputElement>('textbox', { name: 'Efectivo que tienen los pastores' });
    const note = cash.getByRole<HTMLTextAreaElement>('textbox', { name: 'Nota de la diferencia' });
    fireEvent.change(amount, { target: { value: '480000' } });
    fireEvent.change(note, { target: { value: 'Faltan dos billetes' } });

    fireEvent.click(cash.getByRole('button', { name: 'Guardar' }));

    expect((await cash.findByRole('alert')).textContent).toBe('No se guardó. Revise la conexión e intente de nuevo.');
    expect(amount.value).toBe('480000');
    expect(note.value).toBe('Faltan dos billetes');
  });
});

describe('una sola reacción por guardado aceptado (issue 269)', () => {
  it('la plata real avisa una vez por guardado', async () => {
    let done = 0;
    vi.mocked(noteRealMoneyAction).mockReset().mockImplementation(async () => ({ error: null, done: ++done }));
    const onSaved = vi.fn();
    const view = () => (
      <RealMoneySection
        reconciliationId="r1"
        differences={differences}
        canWrite
        reloading={{ status: 'ready', retry: () => {} }}
        onSaved={() => onSaved()}
      />
    );
    const { rerender } = render(view());
    const save = () => account(/^Efectivo/).getByRole('button', { name: 'Guardar' });

    for (const attempt of [1, 2]) {
      fireEvent.click(save());
      await vi.waitFor(() => expect(onSaved).toHaveBeenCalledTimes(attempt));
      await vi.waitFor(() => expect(save()).toHaveProperty('disabled', false));
      rerender(view());
      expect(onSaved).toHaveBeenCalledTimes(attempt);
    }
  });
});
