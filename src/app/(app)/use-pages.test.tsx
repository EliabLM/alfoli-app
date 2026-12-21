import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { usePages, type Paged, type PagesRequest } from './use-pages';

afterEach(cleanup);

type Rows = Paged<number> & { total?: string };

const rowsFrom = (from: number, count: number) => Array.from({ length: count }, (_, index) => from - index);

function answer({ from = 100, count = 30, total = 100, query = '', revision = 1 } = {}): Rows {
  const last = from - count + 1;
  return { page: { rows: rowsFrom(from, count), total, nextCursor: last > 100 - total + 1 ? `after ${last}` : null }, query, revision };
}

function setup(initial = answer(), query = initial.query) {
  const asked: { request: PagesRequest; reply: (value: Rows) => Promise<void>; fail: () => Promise<void> }[] = [];
  const load = (request: PagesRequest) =>
    new Promise<Rows>((resolve, reject) => {
      asked.push({
        request,
        reply: (value) => act(async () => resolve(value)),
        fail: () => act(async () => reject(new TypeError('Failed to fetch'))),
      });
    });
  const hook = renderHook((props) => usePages<number, Rows>(props.initial, load, props.query), { initialProps: { initial, query } });
  const filterBy = (next: string) => hook.rerender({ initial, query: next });
  return { asked, filterBy, ...hook };
}

describe('usePages: more rows', () => {
  it('adds the next page under what was on screen, from where it ended', async () => {
    const { asked, result } = setup();

    act(() => result.current.more());
    expect(result.current.moreStatus).toBe('loading');
    expect(asked.map(({ request }) => request)).toEqual([{ query: '', after: 'after 71' }]);
    await asked[0].reply(answer({ from: 70 }));

    expect(result.current.data.page).toEqual({ rows: rowsFrom(100, 60), total: 100, nextCursor: 'after 41' });
    expect(result.current.moreStatus).toBe('idle');

    act(() => result.current.more());
    expect(asked[1].request.after).toBe('after 41');
  });

  it('keeps what was on screen when they do not arrive, and can ask again', async () => {
    const { asked, result } = setup();

    act(() => result.current.more());
    await asked[0].fail();
    expect(result.current).toMatchObject({ moreStatus: 'failed', status: 'ready' });
    expect(result.current.data.page.rows).toHaveLength(30);

    act(() => result.current.more());
    await asked[1].reply(answer({ from: 70 }));
    expect(result.current.data.page.rows).toHaveLength(60);
  });

  it('brings everything again, from the top, if something changed since the last page', async () => {
    const { asked, result } = setup();

    act(() => result.current.more());
    await asked[0].reply(answer({ from: 70, revision: 2 }));
    expect(asked[1].request).toEqual({ query: '', size: 60 });
    expect(result.current.data.page.rows).toHaveLength(30);
    expect(result.current.moreStatus).toBe('loading');

    const fresh = answer({ from: 101, count: 60, total: 101, revision: 2 });
    await asked[1].reply(fresh);
    expect(result.current).toMatchObject({ data: fresh, moreStatus: 'idle' });
  });
});

describe('usePages: after saving', () => {
  it('asks for as many rows as were on screen, and for the one just saved', async () => {
    const { asked, result } = setup();
    act(() => result.current.more());
    await asked[0].reply(answer({ from: 70 }));

    act(() => result.current.reload('e-new'));
    expect(asked[1].request).toEqual({ query: '', size: 60, showing: 'e-new' });

    act(() => result.current.reload());
    expect(asked[2].request).toEqual({ query: '', size: 60 });
  });
});

describe('usePages: the row just saved, further down than what is on screen', () => {
  const saved = { row: 3, position: 97 };

  async function afterSaving() {
    const view = setup();
    act(() => view.result.current.reload('e-old'));
    await view.asked[0].reply({ ...answer(), saved });
    act(() => view.result.current.more());
    return view;
  }

  it('is still there with more rows on screen', async () => {
    const { asked, result } = await afterSaving();
    await asked[1].reply(answer({ from: 70 }));

    expect(result.current.data.page.rows).toHaveLength(60);
    expect(result.current.data.saved).toEqual(saved);
  });

  it('is asked for again if something changed since the last page', async () => {
    const { asked } = await afterSaving();
    await asked[1].reply(answer({ from: 70, revision: 2 }));

    expect(asked[2].request).toEqual({ query: '', size: 60, showing: 'e-old' });
  });
});

describe('usePages: another filter', () => {
  const expense = { query: 'tipo=gasto', total: 35 };

  it('asks for its first page, and says it is filtering until it comes', async () => {
    const { asked, result, filterBy } = setup();
    expect(result.current.filtering).toBe(false);
    expect(asked).toHaveLength(0);

    filterBy('tipo=gasto');
    expect(asked.map(({ request }) => request)).toEqual([{ query: 'tipo=gasto' }]);
    expect(result.current.filtering).toBe(true);

    await asked[0].reply(answer(expense));
    expect(result.current).toMatchObject({ filtering: false, data: answer(expense) });
  });
});

describe('usePages: answers that come late', () => {
  it('a next page that arrives after another filter or a save does not bring the old list back', async () => {
    const { asked, result, filterBy } = setup();
    act(() => result.current.more());
    filterBy('tipo=gasto');
    await asked[0].reply(answer({ from: 70, revision: 2 }));
    expect(asked).toHaveLength(2);

    await asked[1].reply(answer({ query: 'tipo=gasto', total: 35, revision: 2 }));
    act(() => result.current.more());
    act(() => result.current.reload('e-new'));
    await asked[2].reply(answer({ from: 70, count: 5, total: 35, query: 'tipo=gasto', revision: 3 }));
    expect(asked).toHaveLength(4);
    expect(result.current.data.page.rows).toHaveLength(30);
  });

  it('goes back to what the page brings when the route is loaded again', async () => {
    const { asked, result, rerender } = setup();
    act(() => result.current.more());
    const refreshed = answer({ from: 101, total: 101, revision: 2 });
    rerender({ initial: refreshed, query: '' });
    await asked[0].reply(answer({ from: 70 }));

    expect(asked).toHaveLength(1);
    expect(result.current).toMatchObject({ data: refreshed, moreStatus: 'idle' });

    act(() => result.current.more());
    expect(asked[1].request.after).toBe('after 72');
  });
});
