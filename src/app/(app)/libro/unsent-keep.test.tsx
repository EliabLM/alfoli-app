import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANSWER_LIMIT } from '../answer-limit';
import { OfflineModeProvider } from '../offline/offline-mode';
import { UnsentProvider } from '../offline/unsent';
import type { StoredUnsent } from '../offline/unsent-store';
import { recordAccountTransferAction, recordExpenseAction } from './actions';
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

const OWNER = 'iglesia-1:persona-1';

beforeEach(() => {
  saved.lists = new Map();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
});

function openOnline(recordTithe: boolean) {
  render(
    <OfflineModeProvider enabled owner={OWNER} appVersion="build-1">
      <UnsentProvider>{provider(undefined, recordTithe)}</UnsentProvider>
    </OfflineModeProvider>,
  );
}

describe('un gasto o un traslado que no responde con el modo sin conexión (issue 441)', () => {
  it('el gasto pasa a Sin enviar con el mismo identificador de envío y lo dice', async () => {
    vi.mocked(recordExpenseAction).mockReset().mockImplementation(() => new Promise(() => undefined));
    openOnline(true);
    fireEvent.click(screen.getByRole('tab', { name: 'Gasto' }));
    const form = within(screen.getByRole('form', { name: 'Registrar gasto' }));
    fireEvent.change(form.getByLabelText('Monto'), { target: { value: '30000' } });
    fireEvent.change(form.getByLabelText('Ministerio'), { target: { value: 'm1' } });
    fireEvent.change(form.getByLabelText('Concepto'), { target: { value: 'Arreglo inventado' } });
    fireEvent.click(form.getByRole('button', { name: 'Guardar gasto' }));
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT);

    await vi.waitFor(() => expect(saved.lists.get(OWNER)).toHaveLength(1));
    const [kept] = saved.lists.get(OWNER)!;
    const sent = vi.mocked(recordExpenseAction).mock.calls[0][1].get('submissionId');
    expect(kept).toMatchObject({ kind: 'EXPENSE', submissionId: sent, entry: { id: sent, type: 'EXPENSE', amount: 3_000_000n } });
    expect((await screen.findByText(/Quedó sin enviar en este/)).textContent).toContain('Se envía solo al volver la red.');
  });

  it('el traslado pasa a Sin enviar con el mismo identificador de envío y lo dice', async () => {
    vi.mocked(recordAccountTransferAction).mockReset().mockImplementation(() => new Promise(() => undefined));
    openOnline(false);
    fireEvent.click(screen.getByRole('button', { name: 'Trasladar entre cuentas' }));
    const form = within(screen.getByRole('form', { name: 'Trasladar entre cuentas' }));
    fireEvent.change(form.getByLabelText('Monto'), { target: { value: '200000' } });
    fireEvent.click(within(form.getByRole('radiogroup', { name: 'Cuenta de origen' })).getByRole('radio', { name: /^Efectivo/ }));
    fireEvent.click(within(form.getByRole('radiogroup', { name: 'Cuenta de destino' })).getByRole('radio', { name: /^Nequi del pastor/ }));
    fireEvent.click(form.getByRole('button', { name: 'Registrar traslado entre cuentas' }));
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT);

    await vi.waitFor(() => expect(saved.lists.get(OWNER)).toHaveLength(1));
    const [kept] = saved.lists.get(OWNER)!;
    const sent = vi.mocked(recordAccountTransferAction).mock.calls[0][1].get('submissionId');
    expect(kept).toMatchObject({ kind: 'ACCOUNT_TRANSFER', submissionId: sent, entry: { id: sent, type: 'ACCOUNT_TRANSFER', amount: 20_000_000n } });
  });
});
