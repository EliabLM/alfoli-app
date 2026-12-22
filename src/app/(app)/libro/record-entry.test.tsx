import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANSWER_LIMIT } from '../answer-limit';
import { UNSURE_IF_SAVED } from '../or-offline';
import { OfflineModeProvider } from '../offline/offline-mode';
import { UnsentProvider } from '../offline/unsent';
import type { StoredUnsent } from '../offline/unsent-store';
import { recordAccountTransferAction, recordExpenseAction, recordIncomeAction } from './actions';
import { RecordButtons, RecordEntryProvider } from './record-entry';

const saved = vi.hoisted(() => ({ lists: new Map<string, StoredUnsent[]>() }));

vi.mock('../offline/unsent-store', () => ({
  readUnsent: async (owner: string) => saved.lists.get(owner) ?? [],
  changeUnsent: async (owner: string, change: (items: StoredUnsent[]) => StoredUnsent[]) => {
    const next = change(saved.lists.get(owner) ?? []);
    saved.lists.set(owner, next);
    return next;
  },
  anyUnsent: async () => false,
}));

vi.mock('next/navigation', async (actual) => ({ ...(await actual<typeof import('next/navigation')>()), useRouter: () => ({ refresh: vi.fn() }) }));

vi.mock('./actions', () => ({
  recordIncomeAction: vi.fn(),
  recordExpenseAction: vi.fn(),
  recordAccountTransferAction: vi.fn(),
  recordFundTransferAction: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const ACCOUNTS = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH' as const, active: true, balance: 5_000_000n },
  { id: 'a-np', name: 'Nequi del pastor', kind: 'REGULAR' as const, active: true, balance: 64_000_000n },
  { id: 'a-nt', name: 'Nequi del tesorero', kind: 'REGULAR' as const, active: true, balance: -6_000_000n },
];

const FUNDS = [
  { id: 'f-gn', name: 'General', kind: 'GENERAL' as const },
  { id: 'f-pt', name: 'Protemplo', kind: 'REGULAR' as const },
];

function provider(transferWith?: string, recordTithe = false, onSaved: () => void = vi.fn()) {
  return (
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
      <RecordButtons bookEmpty={false} />
    </RecordEntryProvider>
  );
}

function open(transferWith?: string, recordTithe = false, onSaved: () => void = vi.fn()) {
  render(provider(transferWith, recordTithe, onSaved));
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

describe('registrar un ingreso sin red (issue 437)', () => {
  const OWNER = 'iglesia-1:persona-1';

  function openOffline(recordTithe = true) {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    saved.lists = new Map();
    render(
      <OfflineModeProvider enabled owner={OWNER} appVersion="build-1">
        <UnsentProvider>{provider(undefined, recordTithe)}</UnsentProvider>
      </OfflineModeProvider>,
    );
  }

  it('keeps the income on the device as unsent, without asking the server, and says so', async () => {
    vi.mocked(recordIncomeAction).mockReset();
    openOffline();
    const form = within(screen.getByRole('form', { name: 'Registrar ingreso' }));
    expect(form.getByText(/Sin conexión: queda sin enviar en este/)).toBeTruthy();
    fireEvent.click(form.getByRole('checkbox', { name: 'Anónimo' }));
    fireEvent.change(form.getByLabelText('Monto'), { target: { value: '50000' } });

    fireEvent.click(form.getByRole('button', { name: 'Guardar ingreso' }));

    await vi.waitFor(() => expect(saved.lists.get(OWNER)).toHaveLength(1));
    const [kept] = saved.lists.get(OWNER)!;
    expect(kept).toMatchObject({
      kind: 'INCOME',
      submissionId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      deviceAt: expect.any(Date),
      appVersion: 'build-1',
      input: { fundId: 'f-gn', incomeClass: 'TITHE', anonymous: true, amount: '50.000', accountId: 'a-ef' },
      entry: { id: kept.submissionId, type: 'INCOME', concept: 'Diezmo anónimo', amount: 5_000_000n, anonymous: true },
    });
    expect(recordIncomeAction).not.toHaveBeenCalled();
    expect((await screen.findByText(/Quedó sin enviar en este/)).textContent).toContain('Se envía solo al volver la red.');
  });

  it('each income is its own submission', async () => {
    openOffline();
    const form = within(screen.getByRole('form', { name: 'Registrar ingreso' }));
    for (const amount of ['10000', '20000']) {
      fireEvent.click(form.getByRole('checkbox', { name: 'Anónimo' }));
      fireEvent.change(form.getByLabelText('Monto'), { target: { value: amount } });
      fireEvent.click(form.getByRole('button', { name: 'Guardar ingreso' }));
      await vi.waitFor(() => expect(saved.lists.get(OWNER)?.at(-1)?.input).toMatchObject({ amount: amount === '10000' ? '10.000' : '20.000' }));
    }

    const [first, second] = saved.lists.get(OWNER)!.map(({ submissionId }) => submissionId);
    expect(first).not.toBe(second);
  });

  it('opens expenses and transfers from Registrar too, because they are kept on the device', () => {
    openOffline(false);

    for (const name of ['Registrar ingreso', 'Registrar gasto', 'Trasladar entre cuentas']) {
      expect(screen.getByRole<HTMLButtonElement>('button', { name }).disabled).toBe(false);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Registrar ingreso' }));

    expect(screen.getByRole<HTMLButtonElement>('tab', { name: 'Gasto' }).disabled).toBe(false);
    expect(screen.getByRole<HTMLButtonElement>('tab', { name: 'Trasladar entre cuentas' }).disabled).toBe(false);
  });

  it('keeps an expense on the device as unsent, without asking the server', async () => {
    vi.mocked(recordExpenseAction).mockReset();
    openOffline(false);
    fireEvent.click(screen.getByRole('button', { name: 'Registrar gasto' }));
    const form = within(screen.getByRole('form', { name: 'Registrar gasto' }));
    expect(form.getByText(/Sin conexión: queda sin enviar en este/)).toBeTruthy();
    fireEvent.change(form.getByLabelText('Ministerio'), { target: { value: 'm1' } });
    fireEvent.change(form.getByLabelText('Monto'), { target: { value: '38000' } });
    fireEvent.change(form.getByLabelText('Concepto'), { target: { value: 'Refrigerio de la escuela' } });

    fireEvent.click(form.getByRole('button', { name: 'Guardar gasto' }));

    await vi.waitFor(() => expect(saved.lists.get(OWNER)).toHaveLength(1));
    const [kept] = saved.lists.get(OWNER)!;
    expect(kept).toMatchObject({
      kind: 'EXPENSE',
      submissionId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      deviceAt: expect.any(Date),
      appVersion: 'build-1',
      input: { fundId: 'f-gn', ministryId: 'm1', amount: '38.000', accountId: 'a-ef', concept: 'Refrigerio de la escuela', relatedParty: false },
      entry: { id: kept.submissionId, type: 'EXPENSE', amount: 3_800_000n, ministryId: 'm1' },
    });
    expect(recordExpenseAction).not.toHaveBeenCalled();
    expect((await screen.findByText(/Quedó sin enviar en este/)).textContent).toContain('Se envía solo al volver la red.');
  });

  it('refuses an expense without a ministry with the same words of the server, and keeps nothing', async () => {
    openOffline(false);
    fireEvent.click(screen.getByRole('button', { name: 'Registrar gasto' }));
    const form = within(screen.getByRole('form', { name: 'Registrar gasto' }));
    fireEvent.change(form.getByLabelText('Monto'), { target: { value: '38000' } });

    fireEvent.click(form.getByRole('button', { name: 'Guardar gasto' }));

    expect(await screen.findAllByText('Elija el ministerio que gasta.')).not.toHaveLength(0);
    expect(saved.lists.get(OWNER) ?? []).toEqual([]);
  });

  it('keeps an account transfer on the device as unsent, without asking the server', async () => {
    vi.mocked(recordAccountTransferAction).mockReset();
    openOffline(false);
    fireEvent.click(screen.getByRole('button', { name: 'Trasladar entre cuentas' }));
    const form = within(screen.getByRole('form', { name: 'Trasladar entre cuentas' }));
    expect(form.getByText(/Sin conexión: queda sin enviar en este/)).toBeTruthy();
    fireEvent.change(form.getByLabelText('Monto'), { target: { value: '200000' } });
    fireEvent.click(within(form.getByRole('radiogroup', { name: 'Cuenta de origen' })).getByRole('radio', { name: /^Efectivo/ }));
    fireEvent.click(within(form.getByRole('radiogroup', { name: 'Cuenta de destino' })).getByRole('radio', { name: /^Nequi del pastor/ }));

    fireEvent.click(form.getByRole('button', { name: 'Registrar traslado entre cuentas' }));

    await vi.waitFor(() => expect(saved.lists.get(OWNER)).toHaveLength(1));
    const [kept] = saved.lists.get(OWNER)!;
    expect(kept).toMatchObject({
      kind: 'ACCOUNT_TRANSFER',
      input: { fundId: 'f-gn', fromAccountId: 'a-ef', toAccountId: 'a-np', amount: '200.000' },
      entry: { id: kept.submissionId, type: 'ACCOUNT_TRANSFER', amount: 20_000_000n, accountId: 'a-ef', toAccountId: 'a-np' },
    });
    expect(recordAccountTransferAction).not.toHaveBeenCalled();
  });
});

describe('un ingreso que no responde con el modo sin conexión (issue 441)', () => {
  const OWNER = 'iglesia-1:persona-1';

  function openOnline(enabled: boolean) {
    saved.lists = new Map();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(recordIncomeAction).mockReset().mockImplementation(() => new Promise(() => undefined));
    render(
      <OfflineModeProvider enabled={enabled} owner={enabled ? OWNER : undefined} appVersion="build-1">
        <UnsentProvider>{provider(undefined, true)}</UnsentProvider>
      </OfflineModeProvider>,
    );
    const form = within(screen.getByRole('form', { name: 'Registrar ingreso' }));
    fireEvent.click(form.getByRole('checkbox', { name: 'Anónimo' }));
    fireEvent.change(form.getByLabelText('Monto'), { target: { value: '50000' } });
    fireEvent.click(form.getByRole('button', { name: 'Guardar ingreso' }));
    return form;
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it('pasa a Sin enviar con el mismo identificador de envío y lo dice', async () => {
    openOnline(true);
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT);

    await vi.waitFor(() => expect(saved.lists.get(OWNER)).toHaveLength(1));
    const [kept] = saved.lists.get(OWNER)!;
    const sent = vi.mocked(recordIncomeAction).mock.calls[0][1].get('submissionId');
    expect(kept.submissionId).toBe(sent);
    expect(kept.entry).toMatchObject({ id: sent, type: 'INCOME', amount: 5_000_000n });
    expect((await screen.findByText(/Quedó sin enviar en este/)).textContent).toContain('Se envía solo al volver la red.');
    expect(screen.queryByText(/pudo quedar guardado|No sabemos si se guardó/)).toBeNull();
  });

  it('sigue con el aviso de hoy cuando el modo sin conexión está apagado', async () => {
    const form = openOnline(false);
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT);

    expect((await form.findByRole('alert')).textContent).toBe(UNSURE_IF_SAVED);
    expect(saved.lists.get(OWNER)).toBeUndefined();
  });
});
