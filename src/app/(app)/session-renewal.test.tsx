import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionRenewal } from './session-renewal';

let pathname = '/';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

const HOUR = 60 * 60 * 1000;
const ask = vi.fn<typeof fetch>();

beforeEach(() => {
  pathname = '/';
  vi.useFakeTimers({ toFake: ['Date'] });
  ask.mockReset();
  ask.mockResolvedValue(new Response('{"ok":true}'));
  vi.stubGlobal('fetch', ask);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function open() {
  const view = render(<SessionRenewal />);
  await act(async () => {});
  return view;
}

async function goTo(view: Awaited<ReturnType<typeof open>>, path: string) {
  pathname = path;
  view.rerender(<SessionRenewal />);
  await act(async () => {});
}

const fire = (target: EventTarget, event: string) =>
  act(async () => {
    target.dispatchEvent(new Event(event));
  });

describe('SessionRenewal', () => {
  it('asks for the renewal when the app opens', async () => {
    await open();

    expect(ask).toHaveBeenCalledExactlyOnceWith('/api/auth/renew-session', { method: 'POST' });
  });

  it('does not ask again within the hour of an answer', async () => {
    const view = await open();

    vi.setSystemTime(Date.now() + HOUR - 1000);
    await goTo(view, '/libro');
    await fire(document, 'visibilitychange');
    await fire(window, 'online');

    expect(ask).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['changing screens', (view: Awaited<ReturnType<typeof open>>) => goTo(view, '/libro')],
    ['coming back to the tab', () => fire(document, 'visibilitychange')],
    ['the connection coming back', () => fire(window, 'online')],
  ])('asks again an hour later when %s', async (_case, use) => {
    const view = await open();

    vi.setSystemTime(Date.now() + HOUR + 1000);
    await use(view);

    expect(ask).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['the answer was lost', () => ask.mockRejectedValueOnce(new TypeError('Failed to fetch'))],
    ['the server failed', () => ask.mockResolvedValueOnce(new Response(null, { status: 500 }))],
  ])('asks again on the next use when %s', async (_case, fail) => {
    fail();
    const view = await open();

    await goTo(view, '/libro');

    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('does not ask while the tab is hidden', async () => {
    await open();

    vi.setSystemTime(Date.now() + HOUR + 1000);
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await fire(document, 'visibilitychange');
    hidden.mockRestore();

    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('does not ask twice while an answer is on its way', async () => {
    let answer!: (response: Response) => void;
    ask.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const view = await open();

    await goTo(view, '/libro');

    expect(ask).toHaveBeenCalledTimes(1);
    await act(async () => answer(new Response('{"ok":true}')));
  });
});
