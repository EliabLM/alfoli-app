import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MoneyAccount } from '@/domain/accounts';
import type { CatalogItem } from '@/domain/catalog';
import { countedCashCheck } from '@/domain/count';
import { distributionTemplate, generalBalances, openDistribution, type DistributionBase } from '@/domain/distribution';
import { fortnightSummary } from '@/domain/fortnight-summary';
import type { Fund } from '@/domain/funds';
import type { Entry } from '@/domain/ledger';
import { ledgerSummary } from '@/domain/ledger-summary';
import type { LineItem } from '@/domain/line-items';
import { accountDifferences, type ChurchPerson } from '@/domain/reconciliation';
import { titheProposal } from '@/domain/tithe-of-tithes';
import type { Unsent, UnsentAnswer } from '@/domain/unsent';
import { meetingCopy, type OpenCopy } from '@/domain/unsent-meeting';
import { OfflineModeProvider } from '../offline/offline-mode';
import { UnsentProvider } from '../offline/unsent';
import type { StoredUnsent } from '../offline/unsent-store';
import { saveDistributionAction } from './actions';
import type { Meeting } from './load-meeting';
import { ReconciliationView } from './reconciliation-view';

const saved = vi.hoisted(() => ({ lists: new Map<string, StoredUnsent[]>() }));

vi.mock('../offline/unsent-store', () => ({
  readUnsent: async (owner: string) => saved.lists.get(owner) ?? [],
  changeUnsent: async (owner: string, change: (items: StoredUnsent[]) => StoredUnsent[]) => {
    const next = change(saved.lists.get(owner) ?? []);
    saved.lists.set(owner, next);
    return next;
  },
  anyUnsent: async () => [...saved.lists.values()].some((items) => items.length > 0),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('./actions', () => ({
  openReconciliationAction: vi.fn(),
  renameReconciliationAction: vi.fn(),
  openOpeningBalancesAction: vi.fn(),
  closeReconciliationAction: vi.fn(),
  deleteReconciliationAction: vi.fn(),
  noteCountedCashAction: vi.fn(),
  noteRealMoneyAction: vi.fn(),
  saveOpeningBalancesAction: vi.fn(),
  saveDistributionAction: vi.fn(),
}));
vi.mock('../fondos/actions', () => ({ createFundAction: vi.fn() }));
vi.mock('../libro/actions', () => ({}));
vi.mock('../miembros/actions', () => ({}));

const OWNER = 'iglesia-1:tesorera-1';

const general: Fund = { id: 'f-gn', name: 'General', kind: 'GENERAL', active: true, restricted: false };
const titheFund: Fund = { id: 'f-dd', name: 'Diezmo de diezmos', kind: 'TITHE_OF_TITHES', active: true, restricted: false };
const funds = [general, titheFund];
const accounts: MoneyAccount[] = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true },
  { id: 'a-ne', name: 'Nequi del tesorero', kind: 'REGULAR', active: true },
];
const people: ChurchPerson[] = [{ userId: 'u-te', name: 'Tesorera Inventada', role: 'TREASURER' }];
const ministries: CatalogItem[] = [{ id: 'mi-ad', name: 'Administración', active: true, protected: true, kind: 'ADMINISTRATION' }];

const lineItem = (id: string, name: string, extra: Partial<LineItem> = {}): LineItem => ({
  id,
  name,
  active: true,
  kind: 'REGULAR',
  protected: false,
  type: 'PAYMENT',
  ministryId: 'mi-ad',
  toFundId: null,
  ...extra,
});
const lineItems: LineItem[] = [
  lineItem('r-dd', 'Diezmo de diezmos', { kind: 'TITHE_OF_TITHES', type: 'TRANSFER', ministryId: null, toFundId: titheFund.id, protected: true }),
  lineItem('r-rent', 'Arriendo'),
];

const tithe: Entry = {
  id: 'e-1',
  type: 'INCOME',
  date: '2026-12-15',
  concept: 'Diezmo',
  amount: 60_000_000n,
  fundId: 'f-gn',
  incomeClass: 'TITHE',
  accountId: 'a-ef',
  toAccountId: null,
  toFundId: null,
  memberId: null,
  anonymous: true,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date('2026-12-15T15:00:00Z'),
  reconciliationId: null,
};

const openCopy: OpenCopy = {
  id: '11111111-1111-4111-8111-111111111111',
  status: 'OPEN',
  title: 'Quincena del 15-dic-2026',
  opening: false,
  generalFundOnly: true,
  fortnight: '2026-12-15',
  meetingDate: '2026-12-20',
  openedAt: new Date('2026-12-20T12:00:00Z'),
  closedAt: null,
  attendeeIds: [],
  counted: null,
  noted: {},
};

const base: DistributionBase = {
  saved: false,
  fromPrevious: false,
  lineItems: lineItems.map((item) => ({ ...item, toFundName: item.toFundId ? titheFund.name : null })),
  ministries,
  accounts,
};

function meeting(open: OpenCopy | null): Meeting {
  const entries = [tithe];
  let next = 0;
  const lines = distributionTemplate(null, { lineItems, accounts, ministries }, () => `0b6f6d3e-2a43-4d55-9f43-00000000000${++next}`, titheProposal(entries).proposal);
  const distribution = openDistribution(base, lines, generalBalances(funds, entries), entries);
  const copy = meetingCopy({ entries, funds, accounts, members: [], people, open, lastClosed: null, distribution });
  return {
    open: open && {
      ...open,
      pending: entries,
      ledgerSummary: ledgerSummary(funds, [], entries, accounts),
      differences: accountDifferences(entries, accounts, {}, 'f-gn'),
      countedCash: countedCashCheck(funds, entries, null, accounts),
      summary: fortnightSummary(funds, entries, null),
      openingSheet: null,
      distribution,
      attendeeIds: [],
    },
    canLoadOpening: false,
    people,
    skipped: [],
    copy,
  };
}

const income = (submissionId: string, amount: string): StoredUnsent => ({
  kind: 'INCOME',
  submissionId,
  deviceAt: new Date('2026-12-20T14:40:00Z'),
  appVersion: 'build-1',
  input: { date: '2026-12-20', concept: '', amount, fundId: 'f-gn', incomeClass: 'TITHE', accountId: 'a-ef', anonymous: true },
  entry: { ...tithe, id: submissionId, recordedAt: new Date('2026-12-20T14:40:00Z'), amount: BigInt(amount.replace(/\./g, '')) * 100n },
});

function network(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  });
}

async function show(send?: (item: Unsent, owner: string) => Promise<UnsentAnswer>) {
  const initial = meeting(openCopy);
  await act(async () => {
    render(
      <OfflineModeProvider enabled owner={OWNER} appVersion="build-1">
        <UnsentProvider send={send}>
          <ReconciliationView initial={initial} canWrite load={async () => initial} />
        </UnsentProvider>
      </OfflineModeProvider>,
    );
  });
}

const section = () => within(screen.getByRole('region', { name: 'Reparto' }));
const kept = () => (saved.lists.get(OWNER) ?? []).filter((item) => item.kind === 'MEETING' && item.input.part === 'DISTRIBUTION');
const amountOf = (name: string) => screen.getByLabelText<HTMLInputElement>(name);

beforeEach(() => {
  saved.lists = new Map();
  vi.mocked(saveDistributionAction).mockReset();
  vi.mocked(saveDistributionAction).mockResolvedValue({ error: null, done: 1 });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the distribution without connection (issue 444)', () => {
  it('comes out full, with the unsent tithes in the proposal and what is left counting what is unsent', async () => {
    saved.lists.set(OWNER, [income('00000000-0000-4000-8000-000000000001', '120.000')]);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    await show();

    expect(await screen.findByText('Propuesto: 10 % de los diezmos ($720.000), truncado a miles.')).toBeTruthy();
    expect(screen.getByText('Incluye $120.000 en diezmos sin enviar')).toBeTruthy();
    expect(amountOf('Monto de Diezmo de diezmos en Efectivo').value).toBe('72.000');
    expect(screen.getByTestId('left-a-ef').textContent).toBe('$648.000');
    expect(screen.getByText('Cuenta lo sin enviar de este dispositivo.')).toBeTruthy();
  });

  it('keeps what is typed on the device as one part, marks it and counts it, without asking the server', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await show();

    fireEvent.change(amountOf('Monto de Arriendo en Efectivo'), { target: { value: '100000' } });

    await waitFor(() => expect(kept()).toHaveLength(1), { timeout: 3000 });
    expect(saveDistributionAction).not.toHaveBeenCalled();
    expect(kept()[0]).toMatchObject({
      kind: 'MEETING',
      input: {
        part: 'DISTRIBUTION',
        reconciliationId: openCopy.id,
        lines: expect.arrayContaining([expect.objectContaining({ lineItemId: 'r-rent', parts: [{ accountId: 'a-ef', amount: '100.000' }] })]),
      },
    });
    expect(screen.getByTestId('left-a-ef').textContent).toBe('$440.000');
    expect(await screen.findByText('Guardado en este dispositivo · se envía al volver la red')).toBeTruthy();
    expect(section().getByText('Sin enviar')).toBeTruthy();
  });

  it('keeps only the last one when it is typed again', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await show();

    fireEvent.change(amountOf('Monto de Arriendo en Efectivo'), { target: { value: '100000' } });
    await waitFor(() => expect(kept()).toHaveLength(1), { timeout: 3000 });
    fireEvent.change(amountOf('Monto de Arriendo en Efectivo'), { target: { value: '200000' } });

    await waitFor(() => expect(JSON.stringify(kept())).toContain('200.000'), { timeout: 3000 });
    expect(kept()).toHaveLength(1);
    expect(screen.getByTestId('left-a-ef').textContent).toBe('$340.000');
  });

  it('warns of the overdraft that the unsent tithes and what is typed leave, without blocking', async () => {
    saved.lists.set(OWNER, [income('00000000-0000-4000-8000-000000000001', '120.000')]);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await show();

    fireEvent.change(amountOf('Monto de Arriendo en Efectivo'), { target: { value: '800000' } });

    expect(screen.getByTestId('left-a-ef').textContent).toBe('Faltan $152.000');
    await waitFor(() => expect(kept()).toHaveLength(1), { timeout: 3000 });
  });

  it('keeps it on the device when the signal is lost while saving, instead of failing', async () => {
    vi.mocked(saveDistributionAction).mockRejectedValue(new TypeError('Failed to fetch'));
    await show();

    fireEvent.change(amountOf('Monto de Arriendo en Efectivo'), { target: { value: '100000' } });

    await waitFor(() => expect(kept()).toHaveLength(1), { timeout: 3000 });
    expect(await screen.findByText('Guardado en este dispositivo · se envía al volver la red')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('saves through the server as today when there is connection', async () => {
    await show();

    fireEvent.change(amountOf('Monto de Arriendo en Efectivo'), { target: { value: '100000' } });

    await waitFor(() => expect(saveDistributionAction).toHaveBeenCalledTimes(1), { timeout: 3000 });
    expect(kept()).toHaveLength(0);
  });

  it('asks for connection to create a fund', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await show();

    expect(section().getByRole<HTMLButtonElement>('button', { name: 'Crear fondo' }).disabled).toBe(true);
    expect(section().getByRole<HTMLButtonElement>('button', { name: 'Agregar' }).disabled).toBe(false);
  });

  it('sends it when the network is back and says when it stepped on a change from another device', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const send = vi.fn<(item: Unsent, owner: string) => Promise<UnsentAnswer>>(async () => ({
      sent: true,
      entryId: openCopy.id,
      overwritten: { part: 'DISTRIBUTION', changedAt: new Date('2026-12-20T15:05:00Z'), before: '3 líneas, $338.000', after: '3 líneas, $400.000' },
    }));
    await show(send);
    fireEvent.change(amountOf('Monto de Arriendo en Efectivo'), { target: { value: '100000' } });
    await waitFor(() => expect(kept()).toHaveLength(1), { timeout: 3000 });

    await act(async () => network(true));

    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(send.mock.calls[0][0]).toMatchObject({ kind: 'MEETING', input: { part: 'DISTRIBUTION' } });
    expect(
      await screen.findByText('El reparto que envió pisó uno hecho desde otro dispositivo a las 10:05 a. m. Quedó el suyo; el anterior está en la Bitácora.'),
    ).toBeTruthy();
  });
});
