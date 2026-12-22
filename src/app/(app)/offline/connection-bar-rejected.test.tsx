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

const item = (index: number, errors?: string[]): StoredUnsent => ({
  kind: 'INCOME',
  submissionId: `00000000-0000-4000-8000-00000000000${index}`,
  deviceAt: new Date(`2026-12-20T14:4${index}:00Z`),
  appVersion: 'build-1',
  input: { date: '2026-12-20', concept: '', amount: '10.000', fundId: 'f-gn', incomeClass: 'OFFERING', accountId: 'a-ef' },
  entry: { id: `00000000-0000-4000-8000-00000000000${index}` } as Entry,
  ...(errors ? { errors } : {}),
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
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the bar for what could not be sent (issue 442)', () => {
  it('with network, says how many could not be sent and links to the list to review them', async () => {
    saved.lists = new Map([[OWNER, [item(1, ['La cuenta «Efectivo» está desactivada.'])]]]);
    show();

    await vi.waitFor(() => expect(screen.getByRole('status').textContent).toBe('1 registro no se pudo enviarRevisar'));
    expect(screen.getByRole('link', { name: 'Revisar' }).getAttribute('href')).toBe('/sin-enviar');
  });

  it('uses the plural, and counts only what was refused', async () => {
    saved.lists = new Map([[OWNER, [item(1, ['a']), item(2, ['b']), item(3, ['c'])]]]);
    show();

    await vi.waitFor(() => expect(screen.getByRole('status').textContent).toBe('3 registros no se pudieron enviarRevisar'));
  });

  it('is not there when nothing was refused', async () => {
    saved.lists = new Map();
    show();

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('without network keeps saying «Sin conexión» and counts the refused ones among the unsent', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    saved.lists = new Map([[OWNER, [item(1, ['a']), item(2)]]]);
    show();

    await vi.waitFor(() => expect(screen.getByRole('status').textContent).toBe('Sin conexión · 2 sin enviar'));
  });
});
