import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OfflineApp } from './offline-app';

const reload = vi.hoisted(() => vi.fn());

vi.mock('./reload-page', () => ({ reloadPage: reload }));
vi.mock('./saved-copy-store', () => ({ readSavedCopy: async () => null, updateSavedCopy: async () => undefined }));
vi.mock('./unsent-store', () => ({ readUnsent: async () => [], changeUnsent: async () => [], anyUnsent: async () => false }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/libro',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

const answers = (...results: boolean[]) => {
  const fetchHealth = vi.fn();
  for (const ok of results) fetchHealth.mockImplementationOnce(async () => (ok ? { ok: true } : Promise.reject(new Error('sin red'))));
  vi.stubGlobal('fetch', fetchHealth);
  return fetchHealth;
};

const connected = (value: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value);

async function mount() {
  await act(async () => {
    render(<OfflineApp />);
  });
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  reload.mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('coming back to the app when the network returns (issue 459)', () => {
  it('asks again after a failed answer and reloads when it answers', async () => {
    connected(false);
    const health = answers(false, true);
    await mount();

    connected(true);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(health).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();

    await advance(5_000);
    expect(health).toHaveBeenCalledTimes(2);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('waits longer after each failure, up to 30 seconds', async () => {
    connected(true);
    const health = answers(false, false, false, false, false, false);
    await mount();

    await advance(5_000);
    expect(health).toHaveBeenCalledTimes(1);
    await advance(10_000);
    expect(health).toHaveBeenCalledTimes(2);
    await advance(20_000);
    expect(health).toHaveBeenCalledTimes(3);
    await advance(30_000);
    expect(health).toHaveBeenCalledTimes(4);
    await advance(30_000);
    expect(health).toHaveBeenCalledTimes(5);
  });

  it('asks nothing while the browser says there is no network', async () => {
    connected(false);
    const health = answers(true);
    await mount();

    await advance(120_000);

    expect(health).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('stops asking when the network is lost again', async () => {
    connected(true);
    const health = answers(false, true);
    await mount();
    await advance(5_000);
    expect(health).toHaveBeenCalledTimes(1);

    connected(false);
    await act(async () => {
      window.dispatchEvent(new Event('offline'));
    });
    await advance(120_000);

    expect(health).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
  });

  it('never runs two retry cycles at once', async () => {
    connected(false);
    const health = answers(false, false, false, false);
    await mount();
    connected(true);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      window.dispatchEvent(new Event('online'));
    });
    expect(health).toHaveBeenCalledTimes(1);

    await advance(5_000);

    expect(health).toHaveBeenCalledTimes(2);
  });

  it('clears the timers when it unmounts', async () => {
    connected(false);
    const health = answers(false, true);
    await mount();
    connected(true);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    cleanup();

    await advance(120_000);

    expect(health).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
  });
});
