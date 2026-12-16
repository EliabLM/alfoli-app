import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MoneyAccount } from '@/domain/accounts';
import { countedCashCheck, countSheet } from '@/domain/count';
import { fortnightSummary } from '@/domain/fortnight-summary';
import type { Fund } from '@/domain/funds';
import type { Entry } from '@/domain/ledger';
import { ledgerSummary } from '@/domain/ledger-summary';
import { titheTotals } from '@/domain/tithe-of-tithes';
import { ANSWER_LIMIT } from '../answer-limit';
import type { FormState } from '../form-state';
import { noteCountedCashAction } from './actions';
import type { Meeting } from './load-meeting';
import { ReconciliationView } from './reconciliation-view';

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

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.mocked(noteCountedCashAction).mockReset();
  vi.restoreAllMocks();
});

const funds: Fund[] = [{ id: 'f-gn', name: 'General', kind: 'GENERAL', active: true, restricted: false }];
const accounts: MoneyAccount[] = [{ id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true }];

const offering = (id: string, amount: bigint): Entry => ({
  id,
  type: 'INCOME',
  date: '2026-12-15',
  concept: 'Ofrenda',
  amount,
  fundId: 'f-gn',
  incomeClass: 'OFFERING',
  accountId: 'a-ef',
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date('2026-12-15T15:00:00Z'),
  reconciliationId: null,
});

const meeting = (entries: Entry[]): Meeting => ({
  open: {
    id: 'r-1',
    status: 'OPEN',
    title: 'Quincena del 15-dic-2026',
    opening: false,
    fortnight: '2026-12-15',
    meetingDate: '2026-12-16',
    openedAt: new Date('2026-12-16T12:00:00Z'),
    closedAt: null,
    pending: entries,
    count: countSheet(funds, [], entries, 'r-1', accounts),
    ledgerSummary: ledgerSummary(funds, [], entries, accounts),
    accounts: accounts.map((account) => ({ ...account, balance: 0n })),
    differences: [],
    countedCash: countedCashCheck(funds, entries, null, accounts),
    summary: fortnightSummary(funds, entries, null),
    openingSheet: null,
    distribution: null,
  },
  canLoadOpening: false,
  people: [],
  skipped: [],
  incomeDate: '2026-12-15',
  titheTotals: titheTotals(funds, entries, null, accounts),
});

async function show(canWrite = true) {
  const book = { entries: [offering('e-1', 6_000_000n)], asked: 0 };
  const load = async () => {
    book.asked += 1;
    return meeting(book.entries);
  };
  await act(async () => {
    render(
      <ReconciliationView initial={meeting(book.entries)} canWrite={canWrite} funds={[]} ministries={[]} lineItems={[]} members={[]} today="2026-12-16" load={load} />,
    );
  });
  return book;
}

const block = () => within(screen.getByRole('region', { name: 'Lo que trae el libro' }));
const row = () => block().getByRole('button', { name: /^Ofrendas en efectivo/ });

describe('the title of the open reconciliation (issue 332)', () => {
  it('has its button for the treasurer and not for the pastor', async () => {
    await show();
    expect(screen.getByRole('button', { name: 'Cambiar título' })).toBeTruthy();
    cleanup();

    await show(false);
    expect(screen.getByRole('heading', { name: 'Quincena del 15-dic-2026' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cambiar título' })).toBeNull();
  });
});

describe('«Lo que trae el libro» in the open reconciliation (issue 334)', () => {
  it('goes above the count, for the treasurer and for the pastor', async () => {
    for (const canWrite of [true, false]) {
      await show(canWrite);

      expect(row().textContent).toBe('Ofrendas en efectivo1 movimiento$60.000');
      const summary = screen.getByRole('region', { name: 'Lo que trae el libro' });
      const count = screen.getByRole('region', { name: 'Efectivo contado' });
      expect(summary.compareDocumentPosition(count) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      cleanup();
    }
  });
});

const comeBack = (state: DocumentVisibilityState = 'visible') =>
  act(async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
    document.dispatchEvent(new Event('visibilitychange'));
  });

describe('coming back to the tab of the reconciliation (issue 334)', () => {
  it('shows what changed in the book, and keeps what was being typed and the open row', async () => {
    const book = await show();
    fireEvent.click(row());
    const counted = within(screen.getByRole('region', { name: 'Efectivo contado' })).getByLabelText<HTMLInputElement>('Billetes contados');
    fireEvent.change(counted, { target: { value: '75000' } });
    book.entries = [offering('e-1', 6_000_000n), offering('e-2', 1_500_000n)];

    await comeBack();

    expect(row().textContent).toBe('Ofrendas en efectivo2 movimientos$75.000');
    expect(row().getAttribute('aria-expanded')).toBe('true');
    expect(within(block().getByRole('list', { name: 'Ofrendas en efectivo' })).getAllByRole('listitem')).toHaveLength(2);
    expect(counted.isConnected).toBe(true);
    expect(counted.value).toBe('75.000');
  });

  it('does not ask again when the tab is left', async () => {
    const book = await show();
    const asked = book.asked;

    await comeBack('hidden');
    expect(book.asked).toBe(asked);

    await comeBack('visible');
    expect(book.asked).toBe(asked + 1);
  });

  it('stops asking when the screen closes', async () => {
    const book = await show();
    const asked = book.asked;
    cleanup();

    await comeBack();

    expect(book.asked).toBe(asked);
  });
});

describe('coming back to the tab with the counted cash being saved (issue 338)', () => {
  const SAVED: FormState = { error: null, done: 1 };
  const form = () => within(screen.getByRole('form', { name: 'Efectivo contado' }));
  const amount = () => form().getByLabelText<HTMLInputElement>('Billetes contados');
  const button = () => form().getByRole<HTMLButtonElement>('button', { name: /^Guarda(r efectivo contado|ndo…)$/ });

  function server() {
    const answers: ((state: FormState) => void)[] = [];
    vi.mocked(noteCountedCashAction).mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    return { answer: (state: FormState) => act(async () => answers.at(-1)?.(state)) };
  }

  const save = () => act(async () => void fireEvent.click(button()));

  it('keeps what was typed while it is saved, and gives the button back with the answer', async () => {
    const { answer } = server();
    const book = await show();
    fireEvent.change(amount(), { target: { value: '75000' } });
    await save();
    book.entries = [offering('e-1', 6_000_000n), offering('e-2', 1_500_000n)];

    await comeBack();

    expect(row().textContent).toBe('Ofrendas en efectivo2 movimientos$75.000');
    expect(button().textContent).toBe('Guardando…');
    expect(amount().value).toBe('75.000');

    await answer(SAVED);

    expect(button().textContent).toBe('Guardar efectivo contado');
    expect(noteCountedCashAction).toHaveBeenCalledTimes(1);
  });

  it('keeps it when there was no answer, and lets save it again', async () => {
    vi.useFakeTimers();
    const { answer } = server();
    await show();
    fireEvent.change(amount(), { target: { value: '75000' } });
    await save();
    await act(() => vi.advanceTimersByTimeAsync(ANSWER_LIMIT));
    expect(form().getByRole('alert')).toBeTruthy();

    await comeBack();
    expect(amount().value).toBe('75.000');
    await save();
    await comeBack();

    expect(button().textContent).toBe('Guardando…');
    expect(amount().value).toBe('75.000');

    await answer(SAVED);

    expect(button().textContent).toBe('Guardar efectivo contado');
    expect(noteCountedCashAction).toHaveBeenCalledTimes(2);
  });
});

const names = (role: 'region' | 'tab' | 'form') => screen.getAllByRole(role).map((item) => item.getAttribute('aria-label') ?? text(item));
const text = (item: HTMLElement) => {
  const label = item.getAttribute('aria-labelledby');
  return label ? document.getElementById(label)?.textContent : item.textContent;
};

describe('the reconciliation records no movement (issue 335)', () => {
  it('goes from the book to the cash counted, the real money and the summary, with nothing to record with', async () => {
    await show();

    expect(names('region')).toEqual(['Conciliación abierta', 'Lo que trae el libro', 'Efectivo contado', 'Plata real', 'Resumen de la quincena']);
    expect(names('form')).toEqual(['Efectivo contado']);
    expect(screen.queryAllByRole('button', { name: /^(Guardar|Registrar)/ }).map((button) => button.textContent)).toEqual(['Guardar efectivo contado']);
  });

  it('tells the treasurer, and only the treasurer, that what is missing is recorded in the book', async () => {
    await show();
    expect(screen.getByRole('region', { name: 'Lo que trae el libro' }).textContent).toContain('Si falta alguno, regístrelo en el Libro');
    cleanup();

    await show(false);
    expect(screen.getByRole('region', { name: 'Lo que trae el libro' }).textContent).not.toContain('regístrelo');
  });

  it('has three parts on a phone, and starts at the cash counted', async () => {
    await show();

    expect(names('tab')).toEqual(['Efectivo contado', 'Plata real', 'Resumen']);
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Efectivo contado');
  });

  it('shows on a phone the part of the step chosen', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    await show();
    const choose = (step: string) => act(async () => void window.dispatchEvent(new CustomEvent('reconciliation-step', { detail: step })));

    await choose('plata-real');
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Plata real');
    await choose('reparto');
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Plata real');
    await choose('efectivo-contado');
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Efectivo contado');
  });

  it('does not list again what the book brings before closing, and says when there is nothing', async () => {
    const book = await show();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByText(/No hay movimientos pendientes/)).toBeNull();
    book.entries = [];

    await comeBack();

    expect(screen.getByText(/No hay movimientos pendientes/)).toBeTruthy();
  });
});
