'use client';

import { LoadFailed } from '../load-state';

/** The home page did not load: no connection or a server failure (Design, «No cargó»). */
export default function HomeError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto max-w-[1120px] px-4 pt-4 md:px-10 md:pt-8">
      <LoadFailed title="No pudimos cargar el inicio" onRetry={reset} />
    </main>
  );
}
