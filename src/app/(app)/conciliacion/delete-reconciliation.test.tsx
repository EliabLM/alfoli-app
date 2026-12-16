import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fortnightSummary } from '@/domain/fortnight-summary';
import { countedCashCheck, countSheet } from '@/domain/count';
import { ledgerSummary } from '@/domain/ledger-summary';
import { openingBalanceSheet } from '@/domain/opening-balance';
import { titheTotals } from '@/domain/tithe-of-tithes';
import type { FormState } from '../form-state';
import { deleteReconciliationAction } from './actions';
import { DeleteReconciliation } from './delete-reconciliation';
import type { Meeting } from './load-meeting';
import { ReconciliationView } from './reconciliation-view';
import { LostDistributionNotice, UnsavedDistributionProvider, useUnsavedStore, type UnsavedStore } from './unsaved-distribution';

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
}));
vi.mock('../libro/actions', () => ({
  recordExpenseAction: vi.fn(),
  recordIncomeAction: vi.fn(),
  recordAccountTransferAction: vi.fn(),
}));
vi.mock('../miembros/actions', () => ({}));

const remove = vi.mocked(deleteReconciliationAction);
const sent: (FormDataEntryValue | null)[] = [];
const answerWith = (answer: () => Promise<FormState>) =>
  remove.mockImplementation((_state, form) => {
    sent.push(form.get('reconciliationId'));
    return answer();
  });

beforeEach(() => {
  sent.length = 0;
  remove.mockReset();
  answerWith(async () => ({ error: null, done: 1 }));
  vi.stubGlobal('fetch', async () => new Response());
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

const meeting = (opening: boolean): Meeting => ({
  open: {
    id: 'r-1',
    status: 'OPEN',
    title: opening ? 'Saldos iniciales' : 'Quincena del 15-dic-2026',
    opening,
    fortnight: '2026-12-15',
    meetingDate: '2026-12-16',
    openedAt: new Date('2026-12-16T12:00:00Z'),
    closedAt: null,
    pending: [],
    count: countSheet([], [], [], 'r-1', []),
    ledgerSummary: ledgerSummary([], [], [], []),
    accounts: [],
    differences: [],
    countedCash: countedCashCheck([], [], 'r-1', null, []),
    summary: fortnightSummary([], [], null),
    openingSheet: opening ? openingBalanceSheet([], [], []) : null,
    distribution: null,
  },
  canLoadOpening: false,
  people: [],
  skipped: [],
  incomeDate: '2026-12-15',
  titheTotals: titheTotals([], [], null, []),
});

async function show(initial: Meeting, canWrite: boolean) {
  const load = async () => initial;
  await act(async () => {
    render(<ReconciliationView initial={initial} canWrite={canWrite} funds={[]} ministries={[]} lineItems={[]} members={[]} today="2026-12-16" load={load} />);
  });
}

const offer = () => screen.queryByRole('button', { name: 'Borrar conciliación' });
const dialog = () => within(screen.getByRole('alertdialog', { name: 'Borrar conciliación' }));
const ask = () => fireEvent.click(offer()!);
const confirm = () => act(async () => void fireEvent.click(dialog().getByRole('button', { name: 'Borrar' })));

describe('where an open reconciliation is deleted (issue 333)', () => {
  it('is at the end of it, after closing it, for the treasurer', async () => {
    await show(meeting(false), true);

    const close = screen.getByRole('button', { name: 'Cerrar conciliación' });
    expect(close.compareDocumentPosition(offer()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('is not offered to the pastor', async () => {
    await show(meeting(false), false);

    expect(offer()).toBeNull();
  });

  it('is not offered for the reconciliation of the opening balances', async () => {
    await show(meeting(true), true);

    expect(offer()).toBeNull();
  });

  it('is not offered when none is open', async () => {
    await show({ ...meeting(false), open: null }, true);

    expect(offer()).toBeNull();
  });
});

describe('the confirmation of deleting a reconciliation (issue 333)', () => {
  const form = () => render(<DeleteReconciliation reconciliationId="r-1" title="Quincena del 15-dic-2026" />);

  it('says which one, what is lost and that the entries of the book stay', () => {
    form();
    ask();

    const text = screen.getByRole('alertdialog').textContent;
    expect(text).toContain('Quincena del 15-dic-2026');
    expect(text).toContain('Se pierden el efectivo contado, la plata real, el reparto y los presentes.');
    expect(text).toContain('Los movimientos del Libro se conservan y siguen pendientes.');
    expect(text).toContain('No se puede deshacer.');
    expect(sent).toEqual([]);
  });

  it('deletes nothing when it is cancelled', () => {
    form();
    ask();

    fireEvent.click(dialog().getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(sent).toEqual([]);
  });

  it('sends the reconciliation when it is confirmed', async () => {
    form();
    ask();

    await confirm();

    expect(sent).toEqual(['r-1']);
  });

  it('shows why it was refused', async () => {
    answerWith(async () => ({ error: 'La conciliación ya está cerrada: no se borra.', done: 0 }));
    form();
    ask();

    await confirm();

    expect(dialog().getByRole('alert').textContent).toContain('La conciliación ya está cerrada: no se borra.');
  });

  it('says it is not known whether it was deleted when the request fails', async () => {
    answerWith(async () => {
      throw new TypeError('Failed to fetch');
    });
    form();
    ask();

    await confirm();

    expect(dialog().getByRole('alert').textContent).toContain('No sabemos si la conciliación se borró.');
    expect(dialog().getByRole<HTMLButtonElement>('button', { name: 'Borrar' }).disabled).toBe(false);
  });
});

describe('the unsaved distribution of a deleted reconciliation (issue 333)', () => {
  let store: UnsavedStore;
  function Probe() {
    store = useUnsavedStore()!;
    return null;
  }
  const change = () => ({ at: store.next(), lines: [], error: 'Sin conexión', known: [] });
  const tree = (notice: boolean) => (
    <UnsavedDistributionProvider owner="u-1">
      <Probe />
      {notice ? <LostDistributionNotice openId={null} confirmed /> : <DeleteReconciliation reconciliationId="r-1" title="Quincena del 15-dic-2026" />}
    </UnsavedDistributionProvider>
  );

  it('is forgotten once it is deleted, also what a late save tries to keep', async () => {
    render(tree(false));
    store.keep('r-1', change());
    ask();

    await confirm();

    expect(store.get('r-1')).toBeUndefined();
    store.keep('r-1', change());
    expect(store.get('r-1')).toBeUndefined();
  });

  it('is not told as one that closed while the deletion has no answer yet', async () => {
    answerWith(() => new Promise<FormState>(() => {}));
    const view = render(tree(false));
    ask();
    await confirm();
    store.keep('r-1', change());

    view.rerender(tree(true));

    expect(screen.queryByText(/esa conciliación ya se cerró/)).toBeNull();
    expect(store.get('r-1')).toBeUndefined();
  });

  it('is still kept when the deletion is refused, and told if the reconciliation closes', async () => {
    answerWith(async () => ({ error: 'Solo el tesorero puede hacer cambios.', done: 0 }));
    const view = render(tree(false));
    store.keep('r-1', change());
    ask();

    await confirm();

    expect(store.get('r-1')).toBeDefined();
    view.rerender(tree(true));
    expect(screen.getByText(/esa conciliación ya se cerró o se borró/)).toBeTruthy();
  });
});
