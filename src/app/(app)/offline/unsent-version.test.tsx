import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entry } from '@/domain/ledger';
import type { Unsent, UnsentAnswer } from '@/domain/unsent';
import { OfflineModeProvider } from './offline-mode';
import { UnsentProvider, useUnsent } from './unsent';
import type { StoredUnsent } from './unsent-store';

const saved = vi.hoisted(() => ({ lists: new Map<string, StoredUnsent[]>() }));

vi.mock('./unsent-store', () => ({
  readUnsent: async (owner: string) => saved.lists.get(owner) ?? [],
  changeUnsent: async (owner: string, change: (items: StoredUnsent[]) => StoredUnsent[]) => {
    const next = change(saved.lists.get(owner) ?? []);
    saved.lists.set(owner, next);
    return next;
  },
  anyUnsent: async () => [...saved.lists.values()].some((items) => items.length > 0),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const OWNER = 'iglesia-1:persona-1';
const APP_UPDATED = 'La app se actualizó: revise y envíe otra vez.';

const item = (index: number, appVersion: string): StoredUnsent => ({
  kind: 'INCOME',
  submissionId: `00000000-0000-4000-8000-00000000000${index}`,
  deviceAt: new Date(`2026-12-20T14:4${index}:00Z`),
  appVersion,
  input: { date: '2026-12-20', concept: 'Ofrenda del culto', amount: '46.000', fundId: 'f-gn', incomeClass: 'OFFERING', accountId: 'a-ef' },
  entry: { id: `00000000-0000-4000-8000-00000000000${index}` } as Entry,
});

function Screen() {
  const { items } = useUnsent();
  return <p data-testid="items">{items.map((each) => `${each.appVersion}${each.errors ? `!${each.errors[0]}` : ''}`).join('|')}</p>;
}

beforeEach(() => {
  saved.lists = new Map([[OWNER, [item(1, 'build-anterior'), item(2, 'build-anterior'), item(3, 'build-anterior')]]]);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('what the server cannot accept stays in the list of refused with its reason (issue 446)', () => {
  it('keeps the one the update left unreadable, sends the rest, and does not send it again by itself', async () => {
    const send = vi.fn(async (sent: Unsent): Promise<UnsentAnswer> => (sent.submissionId === item(2, '').submissionId ? { sent: false, errors: [APP_UPDATED] } : { sent: true, entryId: 'e' }));
    render(
      <OfflineModeProvider enabled owner={OWNER}>
        <UnsentProvider send={send}>
          <Screen />
        </UnsentProvider>
      </OfflineModeProvider>,
    );

    await vi.waitFor(() => expect(screen.getByTestId('items').textContent).toBe(`build-anterior!${APP_UPDATED}`));
    await act(async () => undefined);

    expect(send).toHaveBeenCalledTimes(3);
    expect(saved.lists.get(OWNER)).toEqual([{ ...item(2, 'build-anterior'), errors: [APP_UPDATED] }]);
  });
});
