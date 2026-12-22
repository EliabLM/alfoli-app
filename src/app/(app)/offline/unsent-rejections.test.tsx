import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MoneyAccount } from '@/domain/accounts';
import type { Fund } from '@/domain/funds';
import type { Entry } from '@/domain/ledger';
import type { IncomeInput } from '@/domain/ledger';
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
const REASON = 'La cuenta «Nequi del pastor» está desactivada: reactívela o elija otra.';
const general: Fund = { id: 'f-gn', name: 'General', kind: 'GENERAL', active: true, restricted: false };
const accounts: MoneyAccount[] = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true },
  { id: 'a-ne', name: 'Nequi del pastor', kind: 'REGULAR', active: false },
];
const catalogs = { funds: [general], accounts, members: [] };

const rejected = (index: number, accountId: string): StoredUnsent => ({
  kind: 'INCOME',
  submissionId: `00000000-0000-4000-8000-00000000000${index}`,
  deviceAt: new Date(`2026-12-20T14:4${index}:00Z`),
  appVersion: 'build-1',
  input: { date: '2026-12-20', concept: 'Ofrenda del culto', amount: '46.000', fundId: 'f-gn', incomeClass: 'OFFERING', accountId },
  entry: { id: `00000000-0000-4000-8000-00000000000${index}` } as Entry,
  errors: [REASON],
});

let last: ReturnType<typeof useUnsent>;
let result: unknown;

beforeEach(() => {
  result = undefined;
});

function Screen() {
  last = useUnsent();
  return (
    <div>
      <p data-testid="items">{last.items.map((item) => `${(item.input as IncomeInput).accountId}${item.errors ? '!' : ''}`).join(',')}</p>
      <button onClick={async () => (result = await last.correct(last.items[0].submissionId, catalogs, { ...(last.items[0].input as IncomeInput), accountId: 'a-ef' }))}>corregir</button>
      <button onClick={async () => (result = await last.correct(last.items[0].submissionId, catalogs, { ...(last.items[0].input as IncomeInput), accountId: 'a-ne' }))}>corregir mal</button>
      <button onClick={() => last.discard(last.items[0].submissionId)}>descartar</button>
    </div>
  );
}

function show(send: (item: Unsent) => Promise<UnsentAnswer>) {
  render(
    <OfflineModeProvider enabled owner={OWNER}>
      <UnsentProvider send={send}>
        <Screen />
      </UnsentProvider>
    </OfflineModeProvider>,
  );
}

const shown = () => screen.getByTestId('items').textContent;

beforeEach(() => {
  saved.lists = new Map([[OWNER, [rejected(1, 'a-ne'), rejected(2, 'a-ne')]]]);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('correct and discard what the server refused (issue 442)', () => {
  it('keeps what was refused and does not send it again by itself', async () => {
    const send = vi.fn();
    show(send);

    await vi.waitFor(() => expect(shown()).toBe('a-ne!,a-ne!'));
    await act(async () => undefined);
    expect(send).not.toHaveBeenCalled();
  });

  it('a corrected item is sent again with the same submission id, once, and only that one', async () => {
    const send = vi.fn(async (): Promise<UnsentAnswer> => ({ sent: true, entryId: 'e' }));
    show(send);
    await vi.waitFor(() => expect(shown()).toBe('a-ne!,a-ne!'));

    fireEvent.click(screen.getByText('corregir'));

    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ submissionId: rejected(1, 'a-ne').submissionId, input: expect.objectContaining({ accountId: 'a-ef' }) }), OWNER);
    await vi.waitFor(() => expect(result).toMatchObject({ ok: true }));
    await vi.waitFor(() => expect(saved.lists.get(OWNER)).toEqual([rejected(2, 'a-ne')]));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('a correction that still breaks a rule is refused with its reasons and nothing changes', async () => {
    const send = vi.fn();
    show(send);
    await vi.waitFor(() => expect(shown()).toBe('a-ne!,a-ne!'));

    fireEvent.click(screen.getByText('corregir mal'));

    await vi.waitFor(() => expect(result).toEqual({ ok: false, errors: [REASON] }));
    expect(shown()).toBe('a-ne!,a-ne!');
    expect(send).not.toHaveBeenCalled();
  });

  it('discarding removes it from the device and from the list, and the other one stays', async () => {
    show(vi.fn());
    await vi.waitFor(() => expect(shown()).toBe('a-ne!,a-ne!'));

    fireEvent.click(screen.getByText('descartar'));

    await vi.waitFor(() => expect(shown()).toBe('a-ne!'));
    expect(saved.lists.get(OWNER)).toEqual([rejected(2, 'a-ne')]);
  });
});
