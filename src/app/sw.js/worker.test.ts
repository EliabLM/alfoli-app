import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { CACHE_PREFIX, SHELL_PATH, serviceWorkerScript } from './worker';

const ORIGIN = 'https://alfoli.ejemplo.test';

const SHELL = `<!DOCTYPE html><html><head>
<link rel="stylesheet" href="/_next/static/css/app.css" data-precedence="next"/>
<link rel="preload" as="font" href="/_next/static/media/inter.woff2" type="font/woff2"/>
</head><body><script src="/_next/static/chunks/webpack.js" async=""></script>
<script src="/_next/static/chunks/app/sin-conexion/page.js" async=""></script></body></html>`;

const CSS = '@font-face{src:url(/_next/static/media/serif.woff2) format("woff2")}';

class FakeCache {
  entries = new Map<string, Response>();
  key = (request: Request | string) => new URL(typeof request === 'string' ? request : request.url, ORIGIN).pathname;
  async match(request: Request | string) {
    return this.entries.get(this.key(request))?.clone();
  }
  async put(request: Request | string, response: Response) {
    this.entries.set(this.key(request), response);
  }
  async addAll(requests: string[]) {
    const responses = await Promise.all(requests.map((request) => world.network(new Request(new URL(request, ORIGIN)))));
    if (responses.some((response) => !response.ok)) throw new TypeError('addAll');
    requests.forEach((request, index) => this.entries.set(this.key(request), responses[index]));
  }
}

let world: ReturnType<typeof startWorker>;

function startWorker(version = 'v2', existing: string[] = []) {
  const listeners = new Map<string, (event: unknown) => void>();
  const stores = new Map<string, FakeCache>(existing.map((name) => [name, new FakeCache()]));
  const online = { value: true };
  const fetched: Request[] = [];
  const network = vi.fn(async (request: Request): Promise<Response> => {
    fetched.push(request);
    if (!online.value) throw new TypeError('Failed to fetch');
    const { pathname } = new URL(request.url);
    if (pathname === SHELL_PATH) return new Response(SHELL, { headers: { 'Content-Type': 'text/html' } });
    if (pathname.endsWith('.css')) return new Response(CSS);
    return new Response(`body of ${pathname}`);
  });
  const caches = {
    open: async (name: string) => stores.get(name) ?? stores.set(name, new FakeCache()).get(name)!,
    has: async (name: string) => stores.has(name),
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (request: Request | string, options?: { cacheName?: string }) => {
      for (const [name, cache] of stores) {
        if (options?.cacheName && options.cacheName !== name) continue;
        const hit = await cache.match(request);
        if (hit) return hit;
      }
      return undefined;
    },
  };
  const skipWaiting = vi.fn(async () => undefined);
  const claim = vi.fn(async () => undefined);
  const scope: Record<string, unknown> = {
    addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
    location: new URL(`${ORIGIN}/sw.js`),
    caches,
    fetch: (input: Request | string, init?: RequestInit) => network(new Request(typeof input === 'string' ? new URL(input, ORIGIN) : input, init)),
    skipWaiting,
    clients: { claim },
    Request,
    Response,
    URL,
    Set,
    Promise,
  };
  scope.self = scope;
  runInNewContext(serviceWorkerScript(version), scope);

  async function dispatch(type: string, event: Record<string, unknown> = {}) {
    let waited: Promise<unknown> = Promise.resolve();
    let answer: Promise<Response> | undefined;
    listeners.get(type)?.({ ...event, waitUntil: (promise: Promise<unknown>) => (waited = promise), respondWith: (promise: Promise<Response>) => (answer = promise) });
    await waited;
    return answer;
  }
  const request = (path: string, mode: RequestMode = 'cors', method = 'GET') => {
    const built = new Request(new URL(path, ORIGIN), { method });
    Object.defineProperty(built, 'mode', { value: mode });
    return built;
  };
  return { dispatch, request, stores, online, fetched, network, skipWaiting, claim, cache: () => stores.get(`${CACHE_PREFIX}${version}`) };
}

describe('the service worker', () => {
  it('keeps the page without network and everything it loads, asked without the session', async () => {
    world = startWorker();
    await world.dispatch('install');

    expect([...world.cache()!.entries.keys()].sort()).toEqual(
      [
        SHELL_PATH,
        '/_next/static/chunks/app/sin-conexion/page.js',
        '/_next/static/chunks/webpack.js',
        '/_next/static/css/app.css',
        '/_next/static/media/inter.woff2',
        '/_next/static/media/serif.woff2',
      ].sort(),
    );
    expect(world.fetched.find((request) => new URL(request.url).pathname === SHELL_PATH)?.credentials).toBe('omit');
  });

  it('answers a page from the network while there is one, and never keeps it', async () => {
    world = startWorker();
    await world.dispatch('install');
    const answer = await world.dispatch('fetch', { request: world.request('/libro', 'navigate') });

    expect(await (await answer!).text()).toBe('body of /libro');
    expect(world.cache()!.entries.has('/libro')).toBe(false);
  });

  it('answers any page with the page without network when the network fails', async () => {
    world = startWorker();
    await world.dispatch('install');
    world.online.value = false;

    for (const path of ['/libro', '/', '/conciliacion']) {
      const answer = await world.dispatch('fetch', { request: world.request(path, 'navigate') });
      expect(await (await answer!).text()).toBe(SHELL);
    }
  });

  it('does not touch the data of the church or of the session', async () => {
    world = startWorker();
    await world.dispatch('install');
    for (const [path, method] of [
      ['/libro?_rsc=1x2y', 'GET'],
      ['/api/auth/get-session', 'GET'],
      ['/libro/descargar', 'GET'],
      ['/libro', 'POST'],
    ]) {
      expect(await world.dispatch('fetch', { request: world.request(path, 'cors', method) }), path).toBeUndefined();
    }
    expect([...world.cache()!.entries.keys()].some((key) => !key.startsWith('/_next/static/') && key !== SHELL_PATH)).toBe(false);
  });

  it('keeps a file of the app the first time it loads and then answers it without the network', async () => {
    world = startWorker();
    await world.dispatch('install');
    const first = await world.dispatch('fetch', { request: world.request('/_next/static/chunks/app/libro/page.js') });
    expect(await (await first!).text()).toBe('body of /_next/static/chunks/app/libro/page.js');

    world.online.value = false;
    const again = await world.dispatch('fetch', { request: world.request('/_next/static/chunks/app/libro/page.js') });
    expect(await (await again!).text()).toBe('body of /_next/static/chunks/app/libro/page.js');
  });

  it('keeps nothing again once the app took its cache away, while it still answers', async () => {
    world = startWorker();
    await world.dispatch('install');
    world.stores.clear();

    const file = await world.dispatch('fetch', { request: world.request('/_next/static/chunks/app/libro/page.js') });
    expect(await (await file!).text()).toBe('body of /_next/static/chunks/app/libro/page.js');
    world.online.value = false;
    const page = await world.dispatch('fetch', { request: world.request('/libro', 'navigate') });
    expect((await page!).type).toBe('error');
    expect(world.stores.size).toBe(0);
  });

  it('installs a new version whole or not at all, and drops the old one when it takes over', async () => {
    world = startWorker('v3', [`${CACHE_PREFIX}v2`, 'otra-cosa']);
    world.online.value = false;
    await expect(world.dispatch('install')).rejects.toThrow();
    expect(world.cache()?.entries.size ?? 0).toBe(0);

    world.online.value = true;
    await world.dispatch('install');
    await world.dispatch('activate');
    expect([...world.stores.keys()].sort()).toEqual([`${CACHE_PREFIX}v3`, 'otra-cosa']);
    expect(world.claim).toHaveBeenCalled();

    await world.dispatch('message', { data: 'skip-waiting' });
    expect(world.skipWaiting).toHaveBeenCalled();
  });

  it('does not take over by itself: a new version waits until the app asks for it', async () => {
    world = startWorker('v4', [`${CACHE_PREFIX}v3`]);
    await world.dispatch('install');
    await world.dispatch('activate');

    expect(world.skipWaiting).not.toHaveBeenCalled();
    await world.dispatch('message', { data: 'otra-cosa' });
    expect(world.skipWaiting).not.toHaveBeenCalled();
  });

  it('is a script that stands alone, with its version', () => {
    expect(serviceWorkerScript('abc123')).toContain('"abc123"');
    expect(() => startWorker('otra')).not.toThrow();
  });
});
