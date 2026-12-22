import { ANSWER_LIMIT } from '../../answer-limit';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fundLedger, type Outflow } from '@/domain/fund-ledger';
import { fundLedgerCopy } from '@/domain/saved-copy';
import type { FormState } from '../../form-state';
import { OfflineModeProvider } from '../../offline/offline-mode';
import type { SavedCopy } from '../../offline/saved-copy-store';
import { UnsentProvider } from '../../offline/unsent';
import type { StoredUnsent } from '../../offline/unsent-store';
import { fundBook } from './fund-book.fixtures';
import { FundLedgerView } from './fund-ledger-view';

const saved = vi.hoisted(() => ({ lists: new Map<string, StoredUnsent[]>(), copy: null as unknown }));

vi.mock('../../offline/unsent-store', () => ({
  readUnsent: async (owner: string) => saved.lists.get(owner) ?? [],
  changeUnsent: async (owner: string, change: (items: StoredUnsent[]) => StoredUnsent[]) => {
    const next = change(saved.lists.get(owner) ?? []);
    saved.lists.set(owner, next);
    return next;
  },
  anyUnsent: async () => false,
}));

vi.mock('../../offline/saved-copy-store', () => ({
  readSavedCopy: async () => saved.copy,
  updateSavedCopy: async () => undefined,
}));

vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/fondos/f-1',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: vi.fn() }),
}));

const OWNER = 'iglesia-1:persona-1';

const opening: Outflow = { id: 'op-1', fundId: 'f-1', date: '2026-12-01', concept: 'Saldo inicial', amount: 14_000_000n, recordedAt: new Date('2026-12-01T15:00:00Z') };
const spent: Outflow = { id: 'o-1', fundId: 'f-1', date: '2026-12-10', concept: 'Compra de cemento', amount: 5_000_000n, recordedAt: new Date('2026-12-10T15:00:00Z') };
const book = fundLedger({ id: 'f-1' }, [], [spent], [], [opening]);
const copy = fundLedgerCopy(book, [opening, spent], 1);

const FUND = { id: 'f-1', name: 'Fondo inventado', active: true, kind: 'REGULAR' as const };

const record = vi.fn((): Promise<FormState> => new Promise(() => undefined));
const offline = async (): Promise<FormState> => ({ error: 'Necesita conexión', done: 0 });

function show(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  render(
    <OfflineModeProvider enabled owner={OWNER} appVersion="build-1">
      <UnsentProvider>
        <FundLedgerView
          fund={FUND}
          initial={fundBook(book.rows, { balance: book.balance })}
          load={async () => fundBook(book.rows, { balance: book.balance })}
          canWrite
          today="2026-12-20"
          actions={{ record, edit: offline, remove: offline }}
        />
      </UnsentProvider>
    </OfflineModeProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  saved.lists = new Map();
  saved.copy = { schema: 2, owner: OWNER, funds: { 'f-1': { savedAt: new Date('2026-12-20T14:00:00Z'), fund: FUND, copy, canWrite: true } } } satisfies SavedCopy;
  record.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.restoreAllMocks();
});

describe('una salida que no responde con el modo sin conexión (issue 441)', () => {
  it('pasa a Sin enviar con el mismo identificador de envío y lo dice', async () => {
    show(true);
    const form = within(screen.getByRole('form', { name: 'Registrar salida' }));
    fireEvent.change(form.getByLabelText('Concepto'), { target: { value: 'Compra de pintura' } });
    fireEvent.change(form.getByLabelText('Monto'), { target: { value: '30000' } });
    fireEvent.click(form.getByRole('button', { name: 'Registrar salida' }));
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT);

    await vi.waitFor(() => expect(saved.lists.get(OWNER)).toHaveLength(1));
    const [kept] = saved.lists.get(OWNER)!;
    const sent = record.mock.calls[0] as unknown as [unknown, FormData];
    expect(kept).toMatchObject({ kind: 'OUTFLOW', submissionId: sent[1].get('submissionId'), input: { fundId: 'f-1', amount: '30.000' } });
    expect((await screen.findByText(/Quedó sin enviar en este/)).textContent).toContain('Se envía solo al volver la red.');
  });
});
