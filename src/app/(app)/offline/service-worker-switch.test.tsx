import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServiceWorkerSwitch } from './service-worker-switch';

const store = vi.hoisted(() => ({ any: vi.fn<() => Promise<boolean>>() }));

vi.mock('./unsent-store', () => ({ anyUnsent: () => store.any() }));

vi.mock('./saved-copy-store', () => ({ clearCopies: vi.fn(), clearSavedCopy: vi.fn() }));

type Listener = () => void;

function fakeWorker(state = 'installed') {
  const listeners = new Map<string, Listener>();
  return {
    state,
    postMessage: vi.fn(),
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    fire: (type: string) => listeners.get(type)?.(),
  };
}

function installServiceWorker(registration: { waiting: ReturnType<typeof fakeWorker> | null; installing: ReturnType<typeof fakeWorker> | null }, controlled = true) {
  const listeners = new Map<string, Listener>();
  const full = { ...registration, addEventListener: (type: string, listener: Listener) => listeners.set(type, listener), fire: (type: string) => listeners.get(type)?.() };
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { controller: controlled ? {} : null, register: vi.fn(async () => full), getRegistrations: vi.fn(async () => []) },
  });
  return full;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(() => {
  store.any.mockReset();
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('a new version of the app waits while something is Sin enviar (issue 446)', () => {
  it('does not ask the waiting version to take over while something waits to be sent', async () => {
    store.any.mockResolvedValue(true);
    const waiting = fakeWorker();
    installServiceWorker({ waiting, installing: null });

    render(<ServiceWorkerSwitch enabled />);
    await settle();

    expect(waiting.postMessage).not.toHaveBeenCalled();
  });

  it('keeps waiting while there are rejected ones, because they are still Sin enviar', async () => {
    store.any.mockResolvedValue(true);
    const installing = fakeWorker('installing');
    const registration = installServiceWorker({ waiting: null, installing });

    render(<ServiceWorkerSwitch enabled />);
    await settle();
    installing.state = 'installed';
    registration.fire('updatefound');
    installing.fire('statechange');
    await settle();

    expect(installing.postMessage).not.toHaveBeenCalled();
  });

  it('asks it to take over when nothing is Sin enviar', async () => {
    store.any.mockResolvedValue(false);
    const waiting = fakeWorker();
    installServiceWorker({ waiting, installing: null });

    render(<ServiceWorkerSwitch enabled />);

    await vi.waitFor(() => expect(waiting.postMessage).toHaveBeenCalledWith('skip-waiting'));
  });

  it('asks the one that just installed to take over when nothing is Sin enviar', async () => {
    store.any.mockResolvedValue(false);
    const installing = fakeWorker('installing');
    const registration = installServiceWorker({ waiting: null, installing });

    render(<ServiceWorkerSwitch enabled />);
    await settle();
    installing.state = 'installed';
    registration.fire('updatefound');
    installing.fire('statechange');

    await vi.waitFor(() => expect(installing.postMessage).toHaveBeenCalledWith('skip-waiting'));
  });

  it('waits when it cannot read what is Sin enviar', async () => {
    store.any.mockRejectedValue(new Error('IndexedDB'));
    const waiting = fakeWorker();
    installServiceWorker({ waiting, installing: null });

    render(<ServiceWorkerSwitch enabled />);
    await settle();

    expect(waiting.postMessage).not.toHaveBeenCalled();
  });

  it('does not take over a page that no version controls yet', async () => {
    store.any.mockResolvedValue(false);
    const waiting = fakeWorker();
    installServiceWorker({ waiting, installing: null }, false);

    render(<ServiceWorkerSwitch enabled />);
    await settle();

    expect(waiting.postMessage).not.toHaveBeenCalled();
  });
});
