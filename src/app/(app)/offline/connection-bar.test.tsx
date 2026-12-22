import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConnectionBar } from './connection-bar';
import { OfflineModeProvider } from './offline-mode';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function network(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  });
}

describe('the «Sin conexión» bar', () => {
  it('appears when the network goes and leaves when it comes back', () => {
    render(
      <OfflineModeProvider enabled>
        <ConnectionBar />
      </OfflineModeProvider>,
    );
    expect(screen.queryByText('Sin conexión')).toBeNull();

    network(false);
    expect(screen.getByRole('status').textContent).toBe('Sin conexión');

    network(true);
    expect(screen.queryByText('Sin conexión')).toBeNull();
  });

  it('is already there when the page opens without network', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(
      <OfflineModeProvider enabled>
        <ConnectionBar />
      </OfflineModeProvider>,
    );
    expect(screen.getByRole('status').textContent).toBe('Sin conexión');
  });

  it('never shows with the flag off', () => {
    render(
      <OfflineModeProvider enabled={false}>
        <ConnectionBar />
      </OfflineModeProvider>,
    );
    network(false);
    expect(screen.queryByText('Sin conexión')).toBeNull();
  });
});
