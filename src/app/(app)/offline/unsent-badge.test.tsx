import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entry } from '@/domain/ledger';
import { SidebarProvider } from '@/components/ui/sidebar';
import { BottomBar, SideMenu } from '../app-nav';
import { navigationFor } from '../navigation';
import { OfflineModeProvider } from './offline-mode';
import { UnsentProvider } from './unsent';
import { UnsentBadge } from './unsent-badge';
import type { StoredUnsent } from './unsent-store';

const saved = vi.hoisted(() => ({ lists: new Map<string, StoredUnsent[]>() }));

vi.mock('./unsent-store', () => ({
  readUnsent: async (owner: string) => saved.lists.get(owner) ?? [],
  changeUnsent: async (owner: string, change: (items: StoredUnsent[]) => StoredUnsent[]) => change(saved.lists.get(owner) ?? []),
  anyUnsent: async () => false,
}));

vi.mock('next/navigation', () => ({ usePathname: () => '/libro', useRouter: () => ({ refresh: vi.fn() }) }));

const OWNER = 'iglesia-1:persona-1';

const item = (index: number, errors?: string[]): StoredUnsent => ({
  kind: 'INCOME',
  submissionId: `00000000-0000-4000-8000-00000000000${index}`,
  deviceAt: new Date(`2026-12-20T14:4${index}:00Z`),
  appVersion: 'build-1',
  input: { date: '2026-12-20', concept: '', amount: '10.000', fundId: 'f-gn', incomeClass: 'OFFERING', accountId: 'a-ef' },
  entry: { id: `00000000-0000-4000-8000-00000000000${index}` } as Entry,
  ...(errors ? { errors } : {}),
});

const { tabs, more } = navigationFor('TREASURER', new Set(['offline-mode']));

function inProvider(children: React.ReactNode) {
  render(
    <OfflineModeProvider enabled owner={OWNER}>
      <UnsentProvider send={vi.fn()}>{children}</UnsentProvider>
    </OfflineModeProvider>,
  );
}

beforeEach(() => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  saved.lists = new Map([[OWNER, [item(1), item(2, ['a']), item(3)]]]);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the counter of Sin enviar in the menu (issue 442)', () => {
  it('counts what waits and what was refused', async () => {
    inProvider(<UnsentBadge />);

    expect((await screen.findByLabelText('3 sin enviar')).textContent).toBe('3');
  });

  it('is not there when nothing is unsent', async () => {
    saved.lists = new Map();
    inProvider(<UnsentBadge />);

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByLabelText(/sin enviar/)).toBeNull();
  });

  it('the side menu shows it on Sin enviar and on no other item', async () => {
    inProvider(
      <SidebarProvider defaultOpen>
        <SideMenu items={[...tabs, ...more]} />
      </SidebarProvider>,
    );

    const link = screen.getByRole('link', { name: /Sin enviar/ });
    await vi.waitFor(() => expect(link.textContent).toContain('3'));
    expect(screen.getAllByLabelText('3 sin enviar')).toHaveLength(1);
  });

  it('the bottom bar shows it on Más, where Sin enviar lives', async () => {
    inProvider(<BottomBar tabs={tabs} more={more} />);

    const link = screen.getByRole('link', { name: /Más/ });
    await vi.waitFor(() => expect(link.textContent).toContain('3'));
    expect(screen.getAllByLabelText('3 sin enviar')).toHaveLength(1);
  });
});
