import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MoneyAccount } from '@/domain/accounts';
import { countedCashCheck } from '@/domain/count';
import { fortnightSummary } from '@/domain/fortnight-summary';
import type { Fund } from '@/domain/funds';
import type { Entry } from '@/domain/ledger';
import { ledgerSummary } from '@/domain/ledger-summary';
import { accountDifferences, type ChurchPerson } from '@/domain/reconciliation';
import type { Unsent, UnsentAnswer } from '@/domain/unsent';
import { meetingCopy, type OpenCopy } from '@/domain/unsent-meeting';
import { OfflineModeProvider } from '../offline/offline-mode';
import { UnsentProvider } from '../offline/unsent';
import type { StoredUnsent } from '../offline/unsent-store';
import { noteCountedCashAction } from './actions';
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
vi.mock('../libro/actions', () => ({}));
vi.mock('../miembros/actions', () => ({}));

const OWNER = 'iglesia-1:tesorera-1';

const funds: Fund[] = [{ id: 'f-gn', name: 'General', kind: 'GENERAL', active: true, restricted: false }];
const accounts: MoneyAccount[] = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true },
  { id: 'a-ne', name: 'Nequi del tesorero', kind: 'REGULAR', active: true },
];
const people: ChurchPerson[] = [
  { userId: 'u-te', name: 'Tesorera Inventada', role: 'TREASURER' },
  { userId: 'u-pa', name: 'Pastor Inventado', role: 'PASTOR' },
];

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

function meeting(open: OpenCopy | null): Meeting {
  const entries = [tithe];
  const copy = meetingCopy({ entries, funds, accounts, members: [], people, open, lastClosed: null });
  return {
    open: open && {
      ...open,
      pending: entries,
      ledgerSummary: ledgerSummary(funds, [], entries, accounts),
      differences: accountDifferences(entries, accounts, {}, 'f-gn'),
      countedCash: countedCashCheck(funds, entries, null, accounts),
      summary: fortnightSummary(funds, entries, null),
      openingSheet: null,
      distribution: null,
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
  input: { date: '2026-12-20', concept: '', amount, fundId: 'f-gn', incomeClass: 'OFFERING', accountId: 'a-ef' },
  entry: { ...tithe, id: submissionId, incomeClass: 'OFFERING', concept: 'Ofrenda', anonymous: false, amount: BigInt(amount.replace(/\./g, '')) * 100n },
});

function network(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  });
}

async function show(open: OpenCopy | null, send?: (item: Unsent, owner: string) => Promise<UnsentAnswer>, load?: () => Promise<Meeting>) {
  const initial = meeting(open);
  await act(async () => {
    render(
      <OfflineModeProvider enabled owner={OWNER} appVersion="build-1">
        <UnsentProvider send={send}>
          <ReconciliationView initial={initial} canWrite load={load ?? (async () => initial)} />
        </UnsentProvider>
      </OfflineModeProvider>,
    );
  });
}

const closeButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Cerrar conciliación' });

beforeEach(() => {
  saved.lists = new Map();
});

afterEach(() => {
  cleanup();
  vi.mocked(noteCountedCashAction).mockReset();
  vi.restoreAllMocks();
});

describe('the open reconciliation without connection (issue 443)', () => {
  it('keeps the counted cash on the device, marks it and counts it, without asking the server', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await show(openCopy);

    const counted = within(screen.getByRole('region', { name: 'Efectivo contado' }));
    fireEvent.change(counted.getByLabelText('Billetes contados'), { target: { value: '60000' } });
    await act(async () => fireEvent.click(counted.getByRole('button', { name: 'Guardar efectivo contado' })));

    expect(noteCountedCashAction).not.toHaveBeenCalled();
    expect(saved.lists.get(OWNER)).toMatchObject([{ kind: 'MEETING', input: { part: 'COUNTED_CASH', amount: '60.000', reconciliationId: openCopy.id } }]);
    expect(counted.getByTestId('counted-cash-status').textContent).toBe('Cuadra');
    expect(counted.getByText('Sin enviar')).toBeTruthy();
  });

  it('adds the unsent incomes to «Lo que trae el libro» and says how much', async () => {
    saved.lists.set(OWNER, [income('00000000-0000-4000-8000-000000000001', '40.000')]);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await show(openCopy);

    const summary = within(screen.getByRole('region', { name: 'Lo que trae el libro' }));
    expect(summary.getByRole('button', { name: /^Ofrendas en efectivo/ }).textContent).toBe('Ofrendas en efectivo1 movimiento$40.000');
    expect(screen.getByText('+$40.000 sin enviar')).toBeTruthy();
  });

  it('opens one on the device when there is none, with the proposed title', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await show(null);

    fireEvent.click(screen.getByRole('button', { name: 'Abrir conciliación' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Abrir' })));

    expect(saved.lists.get(OWNER)).toMatchObject([{ kind: 'MEETING', input: { part: 'OPEN' } }]);
    expect(screen.getByText('Conciliación abierta')).toBeTruthy();
    expect(screen.getAllByText('Sin enviar').length).toBeGreaterThan(0);
  });

  it('turns off Cerrar without connection and says why', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await show(openCopy);

    expect(closeButton().disabled).toBe(true);
    expect(screen.getByText(/Cerrar necesita conexión\. Lo anotado queda en este/)).toBeTruthy();
  });

  it('turns off Cerrar while something could not be sent, and says why', async () => {
    saved.lists.set(OWNER, [{ ...income('00000000-0000-4000-8000-000000000002', '40.000'), errors: ['La cuenta está desactivada.'] }]);
    await show(openCopy);

    expect(closeButton().disabled).toBe(true);
    expect(screen.getByText('Antes de cerrar, resuelva el registro que no se pudo enviar.')).toBeTruthy();
  });

  it('closes as today with connection and nothing unsent', async () => {
    await show(openCopy);

    expect(closeButton().disabled).toBe(false);
    expect(screen.queryByText(/Cerrar necesita conexión/)).toBeNull();
  });

  it('says when what was sent stepped on a change from another device, with a link to the Bitácora', async () => {
    saved.lists.set(OWNER, [
      {
        kind: 'MEETING',
        submissionId: '00000000-0000-4000-9000-000000000001',
        deviceAt: new Date('2026-12-20T14:50:00Z'),
        appVersion: 'build-1',
        input: { part: 'COUNTED_CASH', amount: '2.158.000', reconciliationId: openCopy.id, copyAt: new Date('2026-12-20T13:00:00Z') },
      },
    ]);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const send = vi.fn(async (): Promise<UnsentAnswer> => ({
      sent: true,
      entryId: openCopy.id,
      overwritten: { part: 'COUNTED_CASH', changedAt: new Date('2026-12-20T15:05:00Z'), before: '$2.150.000', after: '$2.158.000' },
    }));
    await show(openCopy, send);

    await act(async () => network(true));

    expect(
      screen.getByText(
        'El efectivo contado que envió pisó un cambio hecho desde otro dispositivo a las 10:05 a. m. Quedó el suyo, $2.158.000; el anterior, $2.150.000, está en la Bitácora.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver en la Bitácora' }).getAttribute('href')).toBe('/bitacora?sobre=conciliaciones');
  });

  it('asks the server again once what was unsent is sent, so the screen shows what was kept', async () => {
    saved.lists.set(OWNER, [income('00000000-0000-4000-8000-000000000003', '40.000')]);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const send = vi.fn(async (): Promise<UnsentAnswer> => ({ sent: true, entryId: '00000000-0000-4000-8000-000000000003' }));
    const load = vi.fn(async () => meeting(openCopy));
    await show(openCopy, send, load);
    const before = load.mock.calls.length;

    await act(async () => network(true));

    expect(send).toHaveBeenCalledTimes(1);
    expect(load.mock.calls.length).toBeGreaterThan(before);
  });

  it('keeps showing what was sent until the server answers with it, instead of the old figures', async () => {
    saved.lists.set(OWNER, [
      {
        kind: 'MEETING',
        submissionId: '00000000-0000-4000-9000-000000000002',
        deviceAt: new Date('2026-12-20T14:50:00Z'),
        appVersion: 'build-1',
        input: { part: 'COUNTED_CASH', amount: '60.000', reconciliationId: openCopy.id, copyAt: new Date('2026-12-20T13:00:00Z') },
      },
    ]);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    let answer: (meeting: Meeting) => void = () => undefined;
    const load = vi.fn(() => new Promise<Meeting>((resolve) => (answer = resolve)));
    const send = vi.fn(async (): Promise<UnsentAnswer> => ({ sent: true, entryId: openCopy.id }));
    await show(openCopy, send, load);
    await act(async () => answer(meeting(openCopy)));
    const status = () => within(screen.getByRole('region', { name: 'Efectivo contado' })).getByTestId('counted-cash-status').textContent;
    expect(status()).toBe('Cuadra');

    await act(async () => network(true));

    expect(send).toHaveBeenCalledTimes(1);
    expect(status()).toBe('Cuadra');
  });

  it('asks for connection to load the opening balances, which are not noted without network', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const initial = { ...meeting(null), canLoadOpening: true };
    await act(async () => {
      render(
        <OfflineModeProvider enabled owner={OWNER} appVersion="build-1">
          <UnsentProvider>
            <ReconciliationView initial={initial} canWrite load={async () => initial} />
          </UnsentProvider>
        </OfflineModeProvider>,
      );
    });

    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Cargar saldos iniciales' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Abrir conciliación' }).disabled).toBe(false);
  });
});
