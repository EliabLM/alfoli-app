import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entry } from '@/domain/ledger';
import { ConnectionBar } from './connection-bar';
import { OfflineModeProvider } from './offline-mode';
import { UnsentProvider } from './unsent';
import type { StoredUnsent } from './unsent-store';

const saved = vi.hoisted(() => ({ lists: new Map<string, StoredUnsent[]>() }));

vi.mock('./unsent-store', () => ({
  readUnsent: async (owner: string) => saved.lists.get(owner) ?? [],
  changeUnsent: async (owner: string, change: (items: StoredUnsent[]) => StoredUnsent[]) => {
    const next = change(saved.lists.get(owner) ?? []);
    saved.lists.set(owner, next);
    return next;
  },
  anyUnsent: async () => false,
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const OWNER = 'iglesia-1:persona-1';

const item = (index: number): StoredUnsent => ({
  kind: 'INCOME',
  submissionId: `00000000-0000-4000-8000-00000000000${index}`,
  deviceAt: new Date(`2026-12-20T14:4${index}:00Z`),
  appVersion: 'build-1',
  input: { date: '2026-12-20', concept: '', amount: '10.000', fundId: 'f-gn', incomeClass: 'OFFERING', accountId: 'a-ef' },
  entry: { id: `00000000-0000-4000-8000-00000000000${index}` } as Entry,
});

function show() {
  render(
    <OfflineModeProvider enabled owner={OWNER}>
      <UnsentProvider send={vi.fn()}>
        <ConnectionBar />
      </UnsentProvider>
    </OfflineModeProvider>,
  );
}

beforeEach(() => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the «Sin conexión» bar reaches the Sin enviar list (issue 439)', () => {
  it('makes the count a link to the list, so it opens from any screen without network', async () => {
    saved.lists = new Map([[OWNER, [item(1), item(2), item(3)]]]);
    show();

    const link = await screen.findByRole('link', { name: '3 sin enviar' });
    expect(link.getAttribute('href')).toBe('/sin-enviar');
    expect(screen.getByRole('status').textContent).toBe('Sin conexión · 3 sin enviar');
  });

  it('has no link when nothing is unsent', async () => {
    saved.lists = new Map();
    show();

    expect(screen.getByRole('status').textContent).toBe('Sin conexión');
    expect(screen.queryByRole('link')).toBeNull();
  });
});
