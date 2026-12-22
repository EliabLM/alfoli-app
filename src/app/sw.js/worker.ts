export const SHELL_PATH = '/sin-conexion';

export const CACHE_PREFIX = 'alfoli-app-';

type Waiting = { waitUntil(promise: Promise<unknown>): void };
type Fetching = Waiting & { request: Request; respondWith(answer: Promise<Response>): void };
type Messaging = Waiting & { data: unknown };
type WorkerScope = {
  location: URL;
  caches: CacheStorage;
  fetch: typeof fetch;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  addEventListener(type: 'install' | 'activate', listener: (event: Waiting) => void): void;
  addEventListener(type: 'fetch', listener: (event: Fetching) => void): void;
  addEventListener(type: 'message', listener: (event: Messaging) => void): void;
};

function serviceWorker(version: string, shellPath: string, prefix: string) {
  const scope = self as unknown as WorkerScope;
  const cacheName = prefix + version;
  const STATIC_FILES = ['/icon-512.png', '/icon.svg', '/favicon.ico', '/apple-icon.png', '/manifest.webmanifest'];
  const isStatic = (url: URL) => url.pathname.startsWith('/_next/static/') || STATIC_FILES.includes(url.pathname);
  const found = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((match) => match[1]);

  async function keepTheShell() {
    const shell = await scope.fetch(shellPath, { cache: 'reload', credentials: 'omit' });
    if (!shell.ok) throw new Error(`${shellPath}: ${shell.status}`);
    const html = await shell.clone().text();
    const files = new Set(found(html, /(?:src|href)="(\/_next\/static\/[^"]+)"/g));
    for (const sheet of [...files].filter((file) => file.endsWith('.css'))) {
      const css = await scope.fetch(sheet, { credentials: 'omit' });
      if (!css.ok) throw new Error(`${sheet}: ${css.status}`);
      for (const file of found(await css.text(), /url\((\/_next\/static\/[^)"']+)\)/g)) files.add(file);
    }
    const cache = await scope.caches.open(cacheName);
    await cache.addAll([...files]);
    await cache.put(shellPath, shell);
  }

  async function dropOldVersions() {
    const names = await scope.caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(prefix) && name !== cacheName).map((name) => scope.caches.delete(name)));
    await scope.clients.claim();
  }

  async function shellOrError(request: Request) {
    try {
      return await scope.fetch(request);
    } catch {
      const shell = await scope.caches.match(shellPath, { cacheName });
      return shell ?? Response.error();
    }
  }

  async function staticFile(request: Request) {
    if (!(await scope.caches.has(cacheName))) return scope.fetch(request);
    const cache = await scope.caches.open(cacheName);
    const kept = await cache.match(request);
    if (kept) return kept;
    const response = await scope.fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  }

  scope.addEventListener('install', (event) => event.waitUntil(keepTheShell()));
  scope.addEventListener('activate', (event) => event.waitUntil(dropOldVersions()));
  scope.addEventListener('message', (event) => {
    if (event.data === 'skip-waiting') event.waitUntil(scope.skipWaiting());
  });
  scope.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== scope.location.origin) return;
    if (request.mode === 'navigate') return event.respondWith(shellOrError(request));
    if (isStatic(url)) event.respondWith(staticFile(request));
  });
}

export function serviceWorkerScript(version: string): string {
  return `(${serviceWorker.toString()})(${[version, SHELL_PATH, CACHE_PREFIX].map((value) => JSON.stringify(value)).join(', ')});\n`;
}
