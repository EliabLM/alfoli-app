'use client';

import { useEffect } from 'react';
import { CACHE_PREFIX } from '@/app/sw.js/worker';
import { clearSavedCopy } from './saved-copy-store';

export const SERVICE_WORKER = '/sw.js';

const ignore = () => undefined;

function promote(worker: ServiceWorker | null) {
  if (worker && navigator.serviceWorker.controller) worker.postMessage('skip-waiting');
}

async function turnOn() {
  const registration = await navigator.serviceWorker.register(SERVICE_WORKER, { scope: '/', updateViaCache: 'none' });
  promote(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const installing = registration.installing;
    installing?.addEventListener('statechange', () => {
      if (installing.state === 'installed') promote(installing);
    });
  });
}

async function turnOff() {
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(
    registrations
      .filter((registration) => [registration.active, registration.waiting, registration.installing].some((worker) => worker?.scriptURL.endsWith(SERVICE_WORKER)))
      .map((registration) => registration.unregister()),
  );
  if ('caches' in window) {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX)).map((name) => caches.delete(name)));
  }
  await clearSavedCopy();
}

export function ServiceWorkerSwitch({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    (enabled ? turnOn() : turnOff()).catch(ignore);
  }, [enabled]);
  return null;
}
