'use client';

import { LoadFailed } from '../load-state';

export default function ReconciliationError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Conciliación</h1>
      <LoadFailed
        title="No pudimos cargar la conciliación"
        detail="Si estaba guardando algo, compruebe que haya quedado."
        reset={reset}
        className="mt-6 rounded-xl border border-border bg-card"
      />
    </main>
  );
}
