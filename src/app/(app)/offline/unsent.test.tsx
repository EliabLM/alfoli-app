import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entry } from '@/domain/ledger';
import type { Unsent, UnsentAnswer } from '@/domain/unsent';
import { ConnectionBar } from './connection-bar';
import { OfflineModeProvider } from './offline-mode';
import { UnsentProvider, useUnsent } from './unsent';
import type { StoredUnsent } from './unsent-store';

const saved = vi.hoisted(() => ({ lists: new Map<string, StoredUnsent[]>() }));
const refresh = vi.hoisted(() => vi.fn());

vi.mock('./unsent-store', () => ({
  readUnsent: async (owner: string) => saved.lists.get(owner) ?? [],
  changeUnsent: async (owner: string, change: (items: StoredUnsent[]) => StoredUnsent[]) => {
    const next = change(saved.lists.get(owner) ?? []);
    saved.lists.set(owner, next);
    return next;
  },
  anyUnsent: async () => [...saved.lists.values()].some((items) => items.length > 0),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const OWNER = 'iglesia-1:persona-1';

const item = (index: number): StoredUnsent => ({
  kind: 'INCOME',
  submissionId: `00000000-0000-4000-8000-00000000000${index}`,
  deviceAt: new Date(`2026-12-20T14:4${index}:00Z`),
  appVersion: 'build-1',
  input: { date: '2026-12-20', concept: '', amount: `${index}0.000`, fundId: 'f-gn', incomeClass: 'OFFERING', accountId: 'a-ef' },
  entry: { id: `00000000-0000-4000-8000-00000000000${index}` } as Entry,
});

function network(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  });
}

function show(send: (item: Unsent, owner: string) => Promise<UnsentAnswer>) {
  render(
    <OfflineModeProvider enabled owner={OWNER}>
      <UnsentProvider send={send}>
        <ConnectionBar />
      </UnsentProvider>
    </OfflineModeProvider>,
  );
}

const bar = () => screen.queryByRole('status')?.textContent ?? null;

beforeEach(() => {
  saved.lists = new Map([[OWNER, [item(1), item(2), item(3)]]]);
  refresh.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('lo Sin enviar (issue 437)', () => {
  it('the bar says how many are unsent while there is no network, and nothing is sent', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const send = vi.fn();
    show(send);

    await vi.waitFor(() => expect(bar()).toBe('Sin conexión · 3 sin enviar'));
    expect(send).not.toHaveBeenCalled();
  });

  it('when the network comes back sends them by itself, one by one and in order, says «Enviando…» and then goes away', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const answers: ((answer: UnsentAnswer) => void)[] = [];
    const send = vi.fn<(sent: Unsent) => Promise<UnsentAnswer>>(() => new Promise((resolve) => answers.push(resolve)));
    show(send);
    await vi.waitFor(() => expect(bar()).toBe('Sin conexión · 3 sin enviar'));

    network(true);

    for (const index of [1, 2, 3]) {
      await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(index));
      expect(bar()).toBe(`Enviando… ${index} de 3`);
      await act(async () => answers[index - 1]({ sent: true, entryId: `e-${index}` }));
    }

    await vi.waitFor(() => expect(bar()).toBeNull());
    expect(send.mock.calls.map(([sent]) => sent.submissionId)).toEqual([item(1).submissionId, item(2).submissionId, item(3).submissionId]);
    expect(saved.lists.get(OWNER) ?? []).toEqual([]);
    expect(refresh).toHaveBeenCalled();
  });

  it('keeps what the server refuses, with its reason, and sends the rest', async () => {
    const send = vi.fn(async (sent: Unsent): Promise<UnsentAnswer> =>
      sent.submissionId === item(2).submissionId ? { sent: false, errors: ['La cuenta «Efectivo» está desactivada.'] } : { sent: true, entryId: 'e' },
    );
    show(send);

    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(3));
    await vi.waitFor(() => expect(saved.lists.get(OWNER)).toEqual([{ ...item(2), errors: ['La cuenta «Efectivo» está desactivada.'] }]));
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('keeps everything and stops when a send gets no answer', async () => {
    const send = vi.fn(async (): Promise<UnsentAnswer> => {
      throw new TypeError('Failed to fetch');
    });
    show(send);

    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    await act(async () => undefined);
    expect(send).toHaveBeenCalledTimes(1);
    expect(saved.lists.get(OWNER)).toHaveLength(3);
  });

  it('sends each one saying whose it is, the owner of the session', async () => {
    const send = vi.fn<(sent: Unsent, owner: string) => Promise<UnsentAnswer>>(async () => ({ sent: true, entryId: 'e' }));
    show(send);

    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(3));
    expect(send.mock.calls.map(([, whose]) => whose)).toEqual([OWNER, OWNER, OWNER]);
  });

  it('never sends what another person left on the device', async () => {
    saved.lists = new Map([['iglesia-1:otra-persona', [item(1)]]]);
    const send = vi.fn();
    show(send);

    await act(async () => undefined);
    expect(send).not.toHaveBeenCalled();
    expect(bar()).toBeNull();
  });

  it('with nothing unsent and the network on, does not change what it gives the page, so the page is not drawn again while it loads', async () => {
    saved.lists = new Map();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const given: unknown[] = [];
    function Page() {
      given.push(useUnsent());
      return null;
    }
    render(
      <OfflineModeProvider enabled owner={OWNER}>
        <UnsentProvider send={vi.fn()}>
          <Page />
        </UnsentProvider>
      </OfflineModeProvider>,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(new Set(given).size).toBe(1);
  });
});

describe('«Enviando…» por fila (issue 438)', () => {
  it('says which one is being sent now, and only that one', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    let answer: (value: UnsentAnswer) => void = () => undefined;
    const send = vi.fn<(sent: Unsent) => Promise<UnsentAnswer>>(() => new Promise((resolve) => (answer = resolve)));
    const seen: (string | undefined)[] = [];
    function Probe() {
      seen.push(useUnsent().sending?.current);
      return null;
    }
    render(
      <OfflineModeProvider enabled owner={OWNER}>
        <UnsentProvider send={send}>
          <Probe />
        </UnsentProvider>
      </OfflineModeProvider>,
    );

    await vi.waitFor(() => expect(seen).toContain(item(1).submissionId));
    expect(seen).not.toContain(item(2).submissionId);
    await act(async () => answer({ sent: true, entryId: 'e-1' }));
    await vi.waitFor(() => expect(seen).toContain(item(2).submissionId));
  });
});
