import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ledgerSummary } from '@/domain/ledger-summary';
import { formatPesos } from '@/domain/money';
import type { Reconciliations } from '@/server/treasury';
import { ReconciliationView } from './reconciliation-view';

const server = vi.hoisted(() => ({ cash: 0n, save: () => {} }));

vi.mock('./actions', () => ({
  openReconciliationAction: vi.fn(),
  renameReconciliationAction: vi.fn(),
  openOpeningBalancesAction: vi.fn(),
  closeReconciliationAction: vi.fn(),
  deleteReconciliationAction: vi.fn(),
  recordEnvelopeAction: vi.fn(),
  recordCountTransferAction: vi.fn(),
  saveLooseCashAction: vi.fn(),
  deleteLooseCashAction: vi.fn(),
  noteCountedCashAction: vi.fn(),
  noteRealMoneyAction: vi.fn(),
  saveOpeningBalancesAction: vi.fn(),
  saveDistributionAction: vi.fn(),
  loadReconciliationAction: vi.fn(),
}));
vi.mock('../libro/actions', () => ({
  recordExpenseAction: async () => {
    server.save();
    return { done: 1, savedId: 'e1' };
  },
  recordIncomeAction: vi.fn(),
  recordAccountTransferAction: vi.fn(),
  recordFundTransferAction: vi.fn(),
}));
vi.mock('../miembros/actions', () => ({}));

beforeEach(() => {
  server.cash = 50_000_000n;
  server.save = () => {
    server.cash = 2_000_000n;
  };
});
afterEach(cleanup);

const accountsNow = () => [{ id: 'a-ef', name: 'Efectivo', kind: 'CASH' as const, active: true, balance: server.cash }];
const EMPTY = { lines: [], total: 0n };

const reconciliations = (): Reconciliations => ({
  open: {
    id: 'r1',
    status: 'OPEN',
    title: 'Quincena del 30-nov-2026',
    opening: false,
    fortnight: '2026-11-30',
    meetingDate: '2026-12-06',
    openedAt: new Date('2026-12-06T12:00:00Z'),
    closedAt: null,
    pending: [],
    count: { envelopes: EMPTY, looseCash: EMPTY, transfers: { ...EMPTY, tithes: 0n, offerings: 0n, others: 0n, byAccount: [] }, expenses: EMPTY },
    accounts: accountsNow(),
    differences: [],
    countedCash: { counted: null, envelopes: 0n, offerings: 0n, others: { total: 0n, names: [] }, reversals: 0n, registered: 0n, status: 'UNNOTED', difference: null },
    summary: { tithes: 0n, offerings: 0n, fortnight: 0n, previous: { balance: 0n, closed: null }, total: 0n },
    ledgerSummary: ledgerSummary([], [], [], []),
    openingSheet: null,
    distribution: null,
  },
  canLoadOpening: false,
  closed: [],
  people: [],
  skipped: [],
  incomeDate: '2026-11-30',
  titheTotals: { fortnight: { total: 0n, envelopes: 0n, transfers: 0n, reversals: 0n }, previous: { balance: 0n, closed: null } },
});

function show(load: () => Promise<Reconciliations> = async () => reconciliations()) {
  render(
    <ReconciliationView
      initial={reconciliations()}
      canWrite
      funds={[{ id: 'f-gn', name: 'General', kind: 'GENERAL' }]}
      ministries={[{ id: 'm1', name: 'Administración' }]}
      lineItems={[]}
      members={[]}
      today="2026-12-09"
      load={load}
    />,
  );
}

const openPanel = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Registrar gasto' }));
  return screen.getByRole('dialog');
};
const type = (panel: HTMLElement, label: string | RegExp, value: string) => fireEvent.change(within(panel).getByLabelText(label), { target: { value } });

async function saveExpense() {
  const panel = openPanel();
  type(panel, 'Monto', '480000');
  type(panel, 'Ministerio', 'm1');
  type(panel, 'Concepto', 'Servicios');
  fireEvent.submit(within(panel).getByRole('form', { name: 'Registrar gasto' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

describe('the accounts of «Registrar gasto» in the reconciliation (issue 272)', () => {
  it('shows the balances loaded after saving and warns with them', async () => {
    show();
    await saveExpense();

    const panel = openPanel();

    await waitFor(() => expect(panel.textContent).toContain(`Saldo ${formatPesos(2_000_000n)}`));
    type(panel, 'Monto', '30000');

    expect(panel.textContent).toContain('Puede registrarlo igual.');
  });
});

function pendingLoad() {
  let reject!: (reason: Error) => void;
  const promise = new Promise<Reconciliations>((_resolve, refuse) => (reject = refuse));
  return { load: vi.fn(() => promise), fail: () => reject(new Error('offline')) };
}

describe('«Registrar gasto» in the reconciliation when the figures do not load (issue 272)', () => {
  it('shows no balances', async () => {
    const { load, fail } = pendingLoad();
    show(load);
    const panel = openPanel();

    fail();

    await waitFor(() => expect(panel.textContent).not.toContain('Saldo $'));
  });
});

describe('registering an expense blind after a failed reload (issue 272)', () => {
  const button = () => screen.queryByRole('button', { name: 'Registrar gasto' });

  it('is not offered until the figures load again', async () => {
    let failing = true;
    show(async () => {
      if (failing) throw new Error('offline');
      return reconciliations();
    });

    await screen.findByText('No pudimos cargar los gastos');
    expect(button()).toBeNull();
    expect(screen.queryByText(/El último gasto se guardó/)).toBeNull();

    failing = false;
    fireEvent.click(within(screen.getByText('No pudimos cargar los gastos').closest('[role="alert"]') as HTMLElement).getByRole('button'));

    await waitFor(() => expect(button()).not.toBeNull());
  });

  it('says that the last expense was saved', async () => {
    let failing = false;
    server.save = () => {
      failing = true;
    };
    show(async () => {
      if (failing) throw new Error('offline');
      return reconciliations();
    });
    await saveExpense();

    const failed = (await screen.findByText('No pudimos cargar los gastos')).closest('[role="alert"]');

    expect(failed?.textContent).toContain('El último gasto se guardó.');
  });
});

describe('the panel left open when the reload fails (issue 272)', () => {
  it('keeps what was typed and does not let register until the figures load', async () => {
    const { load, fail } = pendingLoad();
    show(load);
    const panel = openPanel();
    type(panel, 'Concepto', 'Servicios');
    const form = () => within(panel).queryByRole('form', { name: 'Registrar gasto' });

    fail();

    const failed = (await within(panel).findByText('No pudimos cargar las cuentas')).closest('[role="alert"]') as HTMLElement;
    expect(form()).toBeNull();

    load.mockImplementation(async () => reconciliations());
    fireEvent.click(within(failed).getByRole('button', { name: 'Intentar de nuevo' }));

    await waitFor(() => expect(form()).not.toBeNull());
    expect(within(panel).getByLabelText<HTMLInputElement>('Concepto').value).toBe('Servicios');
  });

  it('does not let move money between accounts either', async () => {
    const { load, fail } = pendingLoad();
    show(load);
    const panel = openPanel();

    fail();
    await within(panel).findByText('No pudimos cargar las cuentas');
    fireEvent.click(within(panel).getByRole('tab', { name: 'Trasladar entre cuentas' }));

    expect(within(panel).queryByRole('form')).toBeNull();
  });
});
