import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveOpeningBalancesAction } from './actions';
import { OpeningSection } from './opening-section';

vi.mock('./actions', () => ({ saveOpeningBalancesAction: vi.fn(), noteRealMoneyAction: vi.fn() }));
vi.mock('../libro/entry-form', () => ({ AmountField: () => null }));

afterEach(cleanup);

const sheet = (date: string | null, cash: bigint, bank: bigint) =>
  ({
    date,
    accounts: [
      { id: 'a-ef', name: 'Efectivo' },
      { id: 'a-nt', name: 'Nequi del tesorero' },
    ],
    lines: [{ fundId: 'f-general', name: 'General', balances: { 'a-ef': cash, 'a-nt': bank }, total: cash + bank }],
    totals: { byAccount: { 'a-ef': cash, 'a-nt': bank }, total: cash + bank },
  }) as unknown as Parameters<typeof OpeningSection>[0]['sheet'];

const empty = sheet(null, 0n, 0n);
const saved = sheet('2026-11-29', 50_000_000n, 20_000_000n);

const section = (data: typeof empty, onUnsaved: (unsaved: boolean) => void = () => {}) => (
  <OpeningSection
    reconciliationId="r1"
    meetingDate="2026-12-06"
    sheet={data}
    canWrite
    reloading={{ status: 'ready', retry: () => {} }}
    onSaved={() => {}}
    onUnsaved={onUnsaved}
  />
);
const field = (account: string) => screen.getByRole<HTMLInputElement>('textbox', { name: `General en ${account}` });
const date = () => screen.getByLabelText<HTMLInputElement>('Fecha de los saldos');

describe('back in the screen, when the saved opening balances arrive late (issue 280)', () => {
  it('shows the balances and their date, with nothing left to save', () => {
    const onUnsaved = vi.fn();
    const { rerender } = render(section(empty, onUnsaved));

    rerender(section(saved, onUnsaved));

    expect(field('Efectivo').value).toBe('500.000');
    expect(field('Nequi del tesorero').value).toBe('200.000');
    expect(date().value).toBe('2026-11-29');
    expect(screen.queryByText('Hay cambios sin guardar')).toBeNull();
    expect(onUnsaved).toHaveBeenLastCalledWith(false);
  });

  it('keeps what is being typed, and brings the fields that were not touched', () => {
    const { rerender } = render(section(empty));
    fireEvent.change(field('Efectivo'), { target: { value: '600000' } });
    fireEvent.change(date(), { target: { value: '2026-11-22' } });

    rerender(section(saved));

    expect(field('Efectivo').value).toBe('600.000');
    expect(field('Nequi del tesorero').value).toBe('200.000');
    expect(date().value).toBe('2026-11-22');
    expect(screen.getByText('Hay cambios sin guardar')).toBeTruthy();
  });

  it('does not let save until what is on screen is confirmed with the server', () => {
    const at = (confirming: boolean) => (
      <OpeningSection
        reconciliationId="r1"
        meetingDate="2026-12-06"
        sheet={empty}
        canWrite
        reloading={{ status: 'ready', retry: () => {}, confirming }}
        onSaved={() => {}}
        onUnsaved={() => {}}
      />
    );
    const { rerender } = render(at(true));
    const button = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Guardar saldos iniciales' });
    expect(button().disabled).toBe(true);

    rerender(at(false));
    expect(button().disabled).toBe(false);
  });
});

describe('los saldos iniciales sin conexión (issue 281)', () => {
  it('dicen que no se guardaron y conservan lo escrito', async () => {
    vi.mocked(saveOpeningBalancesAction).mockRejectedValue(new TypeError('Failed to fetch'));
    render(section(empty));
    fireEvent.change(field('Efectivo'), { target: { value: '600000' } });
    fireEvent.change(date(), { target: { value: '2026-11-22' } });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar saldos iniciales' }));

    expect((await screen.findByRole('alert')).textContent).toBe('No se guardó. Revise la conexión e intente de nuevo.');
    expect(field('Efectivo').value).toBe('600.000');
    expect(date().value).toBe('2026-11-22');
    expect(screen.getByText('Hay cambios sin guardar')).toBeTruthy();
  });
});

describe('una sola reacción por guardado aceptado (issue 269)', () => {
  it('los saldos iniciales avisan una vez por guardado', async () => {
    let done = 0;
    vi.mocked(saveOpeningBalancesAction).mockReset().mockImplementation(async () => ({ error: null, done: ++done }));
    const onSaved = vi.fn();
    const view = () => (
      <OpeningSection
        reconciliationId="r1"
        meetingDate="2026-12-06"
        sheet={empty}
        canWrite
        reloading={{ status: 'ready', retry: () => {} }}
        onSaved={() => onSaved()}
        onUnsaved={() => {}}
      />
    );
    const { rerender } = render(view());

    for (const attempt of [1, 2]) {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar saldos iniciales' }));
      await vi.waitFor(() => expect(onSaved).toHaveBeenCalledTimes(attempt));
      await screen.findByRole('button', { name: 'Guardar saldos iniciales' });
      rerender(view());
      expect(onSaved).toHaveBeenCalledTimes(attempt);
    }
  });
});
