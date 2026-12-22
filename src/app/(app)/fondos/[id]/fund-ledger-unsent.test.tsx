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

const record = vi.fn(async (): Promise<FormState> => ({ error: null, done: 1 }));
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

const balance = () => screen.getByText('Saldo del fondo').nextElementSibling?.textContent;

beforeEach(() => {
  saved.lists = new Map();
  saved.copy = { schema: 2, owner: OWNER, funds: { 'f-1': { savedAt: new Date('2026-12-20T14:00:00Z'), fund: FUND, copy, canWrite: true } } } satisfies SavedCopy;
  record.mockClear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('una salida de un fondo apartado sin red (issue 438)', () => {
  it('keeps the outflow on the device as unsent, without asking the server, and says so', async () => {
    show(false);
    const form = within(screen.getByRole('form', { name: 'Registrar salida' }));
    fireEvent.change(form.getByLabelText('Concepto'), { target: { value: 'Compra de pintura' } });
    fireEvent.change(form.getByLabelText('Monto'), { target: { value: '30000' } });

    fireEvent.click(form.getByRole('button', { name: 'Registrar salida' }));

    await vi.waitFor(() => expect(saved.lists.get(OWNER)).toHaveLength(1));
    const [kept] = saved.lists.get(OWNER)!;
    expect(kept).toMatchObject({
      kind: 'OUTFLOW',
      submissionId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      deviceAt: expect.any(Date),
      appVersion: 'build-1',
      input: { fundId: 'f-1', concept: 'Compra de pintura', amount: '30.000' },
      outflow: { id: kept.submissionId, fundId: 'f-1', concept: 'Compra de pintura', amount: 3_000_000n },
    });
    expect(record).not.toHaveBeenCalled();
    expect((await screen.findByText(/Quedó sin enviar en este/)).textContent).toContain('Se envía solo al volver la red.');
  });

  it('adds the unsent outflow to the libro del fondo with its mark and takes it off the balance', async () => {
    show(false);
    expect(balance()).toBe('$90.000');
    const form = within(screen.getByRole('form', { name: 'Registrar salida' }));
    fireEvent.change(form.getByLabelText('Concepto'), { target: { value: 'Compra de pintura' } });
    fireEvent.change(form.getByLabelText('Monto'), { target: { value: '30000' } });

    fireEvent.click(form.getByRole('button', { name: 'Registrar salida' }));

    const row = await screen.findByRole('listitem', { name: 'Compra de pintura' });
    expect(within(row).getByText('Sin enviar')).toBeTruthy();
    expect(balance()).toBe('$60.000');
    expect(screen.queryAllByText('Sin enviar')).toHaveLength(1);
  });

  it('shows what was left unsent before, also with the network back while it is sent', async () => {
    const outflow: Outflow = { id: '00000000-0000-4000-8000-000000000001', fundId: 'f-1', date: '2026-12-20', concept: 'Pago pendiente', amount: 1_500_000n, recordedAt: new Date('2026-12-20T15:00:00Z') };
    saved.lists = new Map([
      [
        OWNER,
        [
          {
            kind: 'OUTFLOW',
            submissionId: outflow.id,
            deviceAt: outflow.recordedAt,
            appVersion: 'build-1',
            input: { fundId: 'f-1', date: outflow.date, concept: outflow.concept, amount: '15.000' },
            outflow,
          },
        ],
      ],
    ]);
    show(false);

    expect(await screen.findByRole('listitem', { name: 'Pago pendiente' })).toBeTruthy();
    await vi.waitFor(() => expect(balance()).toBe('$75.000'));
  });

  it('does not offer to correct or delete an outflow already sent while there is no network', () => {
    show(false);

    const row = screen.getByRole('listitem', { name: 'Compra de cemento' });
    for (const name of ['Corregir', 'Borrar']) {
      expect(within(row).getByRole<HTMLButtonElement>('button', { name }).disabled).toBe(true);
    }
  });
});
