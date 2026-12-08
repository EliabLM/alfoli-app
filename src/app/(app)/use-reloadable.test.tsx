import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useReloadable } from './use-reloadable';

// What a screen shows when it asks the server for its figures again (issue 126).

afterEach(cleanup);

/** A `load` whose answers the test gives one by one, in any order. */
function server() {
  const asked: { answer: (value: string) => Promise<void>; fail: () => Promise<void> }[] = [];
  const load = () =>
    new Promise<string>((resolve, reject) => {
      asked.push({
        answer: (value) => act(async () => resolve(value)),
        fail: () => act(async () => reject(new TypeError('Failed to fetch'))),
      });
    });
  return { asked, load };
}

const setup = () => {
  const { asked, load } = server();
  const hook = renderHook(({ initial }) => useReloadable(initial, load), { initialProps: { initial: 'first' } });
  return { asked, ...hook };
};

describe('useReloadable', () => {
  it('says the reload failed, and retrying brings the new figures', async () => {
    const { asked, result } = setup();
    act(() => result.current.reload());
    await asked[0].fail();
    expect(result.current.status).toBe('failed');

    act(() => result.current.retry());
    expect(result.current.status).toBe('retrying');
    await asked[1].answer('second');
    expect(result.current).toMatchObject({ status: 'ready', data: 'second' });
  });

  it('a retry that fails says so again', async () => {
    const { asked, result } = setup();
    act(() => result.current.reload());
    await asked[0].fail();
    act(() => result.current.retry());
    await asked[1].fail();
    expect(result.current.status).toBe('failed');
  });

  it('an older answer does not hide that the last one failed', async () => {
    const { asked, result } = setup();
    act(() => result.current.reload());
    act(() => result.current.reload());
    await asked[1].fail();
    await asked[0].answer('without the last envelope');
    expect(result.current).toMatchObject({ status: 'failed', data: 'first' });
  });

  it('an older failure does not cover newer figures', async () => {
    const { asked, result } = setup();
    act(() => result.current.reload());
    act(() => result.current.reload());
    await asked[1].answer('second');
    await asked[0].fail();
    expect(result.current).toMatchObject({ status: 'ready', data: 'second' });
  });

  it('figures that come with the page replace the failure', async () => {
    const { asked, result, rerender } = setup();
    act(() => result.current.reload());
    await asked[0].fail();
    rerender({ initial: 'from the server' });
    expect(result.current).toMatchObject({ status: 'ready', data: 'from the server' });
  });
});
