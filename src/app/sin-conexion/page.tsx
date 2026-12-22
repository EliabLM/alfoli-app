import { Suspense } from 'react';
import type { Metadata } from 'next';
import { OfflineApp } from '../(app)/offline/offline-app';

export const dynamic = 'force-static';

export const metadata: Metadata = { title: 'Sin conexión' };

export default function OfflinePage() {
  return (
    <Suspense>
      <OfflineApp />
    </Suspense>
  );
}
