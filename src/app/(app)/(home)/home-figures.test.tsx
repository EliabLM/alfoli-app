import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Home } from '@/domain/home';
import type { Entry } from '@/domain/ledger';
import { OfflineModeProvider } from '../offline/offline-mode';
import { UnsentProvider } from '../offline/unsent';
import type { StoredUnsent } from '../offline/unsent-store';
import { HomeFigures } from './home-figures';

const saved = vi.hoisted(() => ({ lists: new Map<string, StoredUnsent[]>() }));

vi.mock('../offline/unsent-store', () => ({
  readUnsent: async (owner: string) => saved.lists.get(owner) ?? [],
  changeUnsent: async () => [],
  anyUnsent: async () => false,
}));

vi.mock('next/navigation', async (actual) => ({ ...(await actual<typeof import('next/navigation')>()), useRouter: () => ({ refresh: vi.fn() }) }));

vi.mock('next/link', () => ({ default: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => <a href={href} {...props}>{children}</a> }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const OWNER = 'iglesia-1:persona-1';

const HOME: Home = {
  nextMeeting: { title: 'Quincena del 15-dic-2026', skippedWarning: null, pending: null, open: null, nextStep: null, counts: { tithes: 0, offerings: 0 } },
  balances: {
    general: { total: 100_000_000n, byAccount: [{ accountId: 'a-ef', name: 'Efectivo', balance: 100_000_000n }] },
    funds: [],
    openingNote: null,
  },
  lastMeeting: null,
  trend: null,
};

const offering: StoredUnsent = {
  kind: 'INCOME',
  submissionId: '00000000-0000-4000-8000-000000000001',
  deviceAt: new Date('2026-12-20T14:40:00Z'),
  appVersion: 'build-1',
  input: { date: '2026-12-20', concept: 'Ofrenda del culto', amount: '412.000', fundId: 'f-gn', incomeClass: 'OFFERING', accountId: 'a-ef' },
  entry: {
    id: '00000000-0000-4000-8000-000000000001',
    type: 'INCOME',
    date: '2026-12-20',
    concept: 'Ofrenda del culto',
    amount: 41_200_000n,
    fundId: 'f-gn',
    incomeClass: 'OFFERING',
    accountId: 'a-ef',
    toAccountId: null,
    toFundId: null,
    memberId: null,
    ministryId: null,
    lineItemId: null,
    relatedParty: false,
    recordedAt: new Date('2026-12-20T14:40:00Z'),
    reconciliationId: null,
  } satisfies Entry,
};

describe('the figures of the Inicio with what is unsent (issue 437)', () => {
  it('add the unsent incomes to the Saldos and to Para la próxima reunión', async () => {
    saved.lists = new Map([[OWNER, [offering]]]);
    render(
      <OfflineModeProvider enabled owner={OWNER}>
        <UnsentProvider>
          <HomeFigures nextMeeting={HOME.nextMeeting} balances={HOME.balances} canWrite />
        </UnsentProvider>
      </OfflineModeProvider>,
    );

    await vi.waitFor(() => expect(within(screen.getByRole('region', { name: /^Saldos$/ })).getAllByText('$1.412.000').length).toBeGreaterThan(0));
    expect(within(screen.getByRole('region', { name: 'Para la próxima reunión' })).getByText('1 ofrenda registrada, aún sin conciliar.')).toBeTruthy();
  });

  it('show the figures as they came when nothing is unsent', () => {
    saved.lists = new Map();
    render(
      <OfflineModeProvider enabled owner={OWNER}>
        <UnsentProvider>
          <HomeFigures nextMeeting={HOME.nextMeeting} balances={HOME.balances} canWrite />
        </UnsentProvider>
      </OfflineModeProvider>,
    );

    expect(within(screen.getByRole('region', { name: /^Saldos$/ })).getAllByText('$1.000.000').length).toBeGreaterThan(0);
  });
});
