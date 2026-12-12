import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { recordExpenseAction, recordIncomeAction } from './actions';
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

function open(transferWith?: string, recordTithe = false, onSaved: () => void = vi.fn()) {
  render(
    <RecordEntryProvider
      funds={FUNDS}
      accounts={ACCOUNTS}
      ministries={[{ id: 'm1', name: 'Administración' }]}
      lineItems={[]}
      members={[]}
      today="2026-12-09"
      incomeDate="2026-11-30"
      titheTotals={{ fortnight: { total: 0n, envelopes: 0n, transfers: 0n, reversals: 0n }, previous: { balance: 0n, closed: null } }}
      reloading={{ status: 'ready', retry: vi.fn() }}
      onSaved={onSaved}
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

describe('registrar sin conexión (issue 281)', () => {
  const UNSURE = 'No sabemos si se guardó. Cuando vuelva la conexión, guárdelo otra vez sin cerrar este formulario: no quedará repetido. Si lo cerró o recargó la página, revise primero si ya aparece.';

  it('un ingreso dice que no sabe si se guardó y conserva lo escrito', async () => {
    vi.mocked(recordIncomeAction).mockRejectedValue(new TypeError('Failed to fetch'));
    open(undefined, true);
    const form = within(screen.getByRole('form', { name: 'Registrar ingreso' }));
    fireEvent.click(form.getByRole('checkbox', { name: 'Anónimo' }));
    fireEvent.change(form.getByLabelText('Monto'), { target: { value: '5000' } });

    fireEvent.click(form.getByRole('button', { name: 'Guardar ingreso' }));

    expect((await form.findByRole('alert')).textContent).toBe(UNSURE);
    expect(form.getByLabelText<HTMLInputElement>('Monto').value).toBe('5.000');
    expect(form.getByRole<HTMLInputElement>('checkbox', { name: 'Anónimo' }).checked).toBe(true);
  });

  it('un gasto dice que no sabe si se guardó y conserva lo escrito', async () => {
    vi.mocked(recordExpenseAction).mockRejectedValue(new TypeError('Failed to fetch'));
    open(undefined, true);
    fireEvent.click(screen.getByRole('tab', { name: 'Gasto' }));
    const form = within(screen.getByRole('form', { name: 'Registrar gasto' }));
    fireEvent.change(form.getByLabelText('Monto'), { target: { value: '30000' } });
    fireEvent.change(form.getByLabelText('Ministerio'), { target: { value: 'm1' } });
    fireEvent.change(form.getByLabelText('Concepto'), { target: { value: 'Arreglo inventado' } });

    fireEvent.click(form.getByRole('button', { name: 'Guardar gasto' }));

    expect((await form.findByRole('alert')).textContent).toBe(UNSURE);
    expect(form.getByLabelText<HTMLInputElement>('Concepto').value).toBe('Arreglo inventado');
    expect(form.getByLabelText<HTMLSelectElement>('Ministerio').value).toBe('m1');
  });
});

describe('repetir un ingreso o un gasto (issue 301)', () => {
  it.each([
    ['ingreso', recordIncomeAction],
    ['gasto', recordExpenseAction],
  ])('el %s manda el mismo identificador mientras no haya respuesta', async (kind, action) => {
    vi.mocked(action).mockReset().mockRejectedValue(new TypeError('Failed to fetch'));
    open(undefined, true);
    if (kind === 'gasto') fireEvent.click(screen.getByRole('tab', { name: 'Gasto' }));
    const form = within(screen.getByRole('form', { name: `Registrar ${kind}` }));
    if (kind === 'ingreso') fireEvent.click(form.getByRole('checkbox', { name: 'Anónimo' }));
    else {
      fireEvent.change(form.getByLabelText('Ministerio'), { target: { value: 'm1' } });
      fireEvent.change(form.getByLabelText('Concepto'), { target: { value: 'Arreglo inventado' } });
    }
    fireEvent.change(form.getByLabelText('Monto'), { target: { value: '5000' } });

    for (const attempt of [1, 2]) {
      fireEvent.click(form.getByRole('button', { name: `Guardar ${kind}` }));
      await vi.waitFor(() => expect(action).toHaveBeenCalledTimes(attempt));
      await form.findByRole('button', { name: `Guardar ${kind}` });
    }

    const [first, second] = vi.mocked(action).mock.calls.map(([, data]) => data.get('submissionId'));
    expect([first, second]).toEqual([expect.stringMatching(/^[0-9a-f-]{36}$/), first]);
  });
});

describe('el ingreso que ya había quedado (issue 301)', () => {
  it('lo dice, deja el formulario abierto y vuelve a pedir el libro', async () => {
    vi.mocked(recordIncomeAction).mockReset().mockResolvedValue({ error: 'El envío anterior sí quedó guardado.', done: 0, earlier: true });
    const onSaved = vi.fn();
    open(undefined, true, onSaved);
    const form = within(screen.getByRole('form', { name: 'Registrar ingreso' }));
    fireEvent.click(form.getByRole('checkbox', { name: 'Anónimo' }));
    fireEvent.change(form.getByLabelText('Monto'), { target: { value: '5000' } });

    fireEvent.click(form.getByRole('button', { name: 'Guardar ingreso' }));

    await form.findByRole('alert');
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(form.getByLabelText<HTMLInputElement>('Monto').value).toBe('5.000');
  });
});
