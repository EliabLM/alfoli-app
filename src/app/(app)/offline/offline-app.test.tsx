import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MoneyAccount } from '@/domain/accounts';
import { countedCashCheck } from '@/domain/count';
import { fortnightSummary } from '@/domain/fortnight-summary';
import type { Fund } from '@/domain/funds';
import type { Entry } from '@/domain/ledger';
import { ledgerSummary } from '@/domain/ledger-summary';
import { accountDifferences, type ChurchPerson } from '@/domain/reconciliation';
import { meetingCopy, type OpenCopy } from '@/domain/unsent-meeting';
import type { ClosedBook } from '../conciliacion/closed-items';
import type { Minutes } from '@/server/treasury';
import type { Meeting } from '../conciliacion/load-meeting';
import { OfflineApp } from './offline-app';
import type { SavedCopy } from './saved-copy-store';

const state = vi.hoisted(() => ({ copy: null as SavedCopy | null, pathname: '/conciliacion' }));

vi.mock('./saved-copy-store', () => ({ readSavedCopy: async () => state.copy, updateSavedCopy: async () => undefined }));
vi.mock('./unsent-store', () => ({ readUnsent: async () => [], changeUnsent: async () => [], anyUnsent: async () => false }));
vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));
vi.mock('../conciliacion/actions', () => ({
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
vi.mock('../libro/actions', () => ({}));
vi.mock('../miembros/actions', () => ({}));
vi.mock('./actions', () => ({}));

const funds: Fund[] = [{ id: 'f-gn', name: 'General', kind: 'GENERAL', active: true, restricted: false }];
const accounts: MoneyAccount[] = [{ id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true }];
const people: ChurchPerson[] = [{ userId: 'u-te', name: 'Tesorera Inventada', role: 'TREASURER' }];

const tithe: Entry = {
  id: 'e-1',
  type: 'INCOME',
  date: '2026-12-15',
  concept: 'Diezmo',
  amount: 6_000_000n,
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
  title: 'Quincena inventada',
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

const meeting: Meeting = {
  open: {
    ...openCopy,
    pending: [tithe],
    ledgerSummary: ledgerSummary(funds, [], [tithe], accounts),
    differences: accountDifferences([tithe], accounts, {}, 'f-gn'),
    countedCash: countedCashCheck(funds, [tithe], null, accounts),
    summary: fortnightSummary(funds, [tithe], null),
    openingSheet: null,
    distribution: null,
    attendeeIds: [],
  },
  canLoadOpening: false,
  people,
  skipped: [],
  copy: meetingCopy({ entries: [tithe], funds, accounts, members: [], people, open: openCopy, lastClosed: null }),
};

const closed: ClosedBook = {
  page: {
    rows: [{ id: 'r-0', name: 'Quincena cerrada inventada', meeting: '6-dic-2026', movements: 3, how: { text: 'Cuadró', warns: false } }],
    total: 1,
    nextCursor: null,
  },
  query: '',
  revision: 0,
  filters: {},
};

const minutes = {
  id: 'r-0',
  title: 'Quincena cerrada inventada',
  opening: false,
  meetingDate: '2026-12-06',
  entryCount: 0,
  attendees: [{ userId: 'u-te', name: 'Tesorera Inventada', role: 'TREASURER' }],
  neighbours: { previous: null, next: null },
  movements: [],
  sheet: {
    summary: { tithes: 0n, offerings: 0n, fortnight: 0n, previous: 0n, total: 0n, distributed: 0n, left: 0n },
    blocks: [],
    control: null,
  },
} as unknown as Minutes;

function saved(withMeeting: boolean): SavedCopy {
  return {
    schema: 2,
    owner: 'iglesia-1:tesorera-1',
    session: { churchName: 'Iglesia Inventada', user: { name: 'Tesorera Inventada', email: 'tesorera@ejemplo.test' }, role: 'TREASURER', tabs: [], more: [] },
    ...(withMeeting ? { meeting: { savedAt: new Date(), meeting, canWrite: true }, closed, minutes: { savedAt: new Date(), minutes } } : {}),
  };
}

async function show(copy: SavedCopy) {
  state.copy = copy;
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await act(async () => {
    render(<OfflineApp />);
  });
}

afterEach(() => {
  state.pathname = '/conciliacion';
  cleanup();
  vi.restoreAllMocks();
});

describe('the Conciliación without network, from the Copia guardada (issue 443)', () => {
  it('shows the open reconciliation kept on the device, with the time of the copy', async () => {
    await show(saved(true));

    const open = within(screen.getByRole('region', { name: 'Conciliación abierta' }));
    expect(open.getByText('Quincena inventada')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Efectivo contado' })).toBeTruthy();
    expect(screen.getByText(/^Copia guardada de hoy, /)).toBeTruthy();
  });

  it('shows the closed reconciliations kept on the device', async () => {
    await show(saved(true));

    expect(screen.getAllByText('Quincena cerrada inventada').length).toBeGreaterThan(0);
  });

  it('says the device did not keep it when it was never opened with network', async () => {
    await show(saved(false));

    expect(screen.getByText('Este dispositivo no guardó la Conciliación. Ábrala con conexión para tenerla sin ella.')).toBeTruthy();
  });

  it('shows the last closed minutes kept on the device', async () => {
    state.pathname = '/conciliacion/r-0';
    await show(saved(true));

    expect(screen.getAllByRole('heading', { name: 'Acta · Quincena cerrada inventada', level: 1 }).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Tesorera Inventada').length).toBeGreaterThan(0);
    expect(screen.getByText(/^Copia guardada de hoy, /)).toBeTruthy();
  });

  it('says only the last closed minutes are kept when another one is asked for', async () => {
    state.pathname = '/conciliacion/r-9';
    await show(saved(true));

    expect(screen.getByText('Sin conexión, este dispositivo solo tiene la última acta cerrada. Ábrala con conexión para ver esta.')).toBeTruthy();
  });
});
