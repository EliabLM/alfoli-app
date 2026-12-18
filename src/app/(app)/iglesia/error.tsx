'use client';

import { WifiOff } from 'lucide-react';
import { RetryButton } from '../retry-button';

export default function ChurchDetailsError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex max-w-[860px] flex-col items-center gap-2.5 px-4 py-12 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <WifiOff aria-hidden="true" className="size-[26px]" />
      </span>
      <h2 className="font-sans text-[17px] font-bold">No pudimos cargar los datos de la iglesia</h2>
      <p className="text-[15px] text-muted-foreground">Revise la conexión a internet e intente de nuevo.</p>
      <RetryButton reset={reset} size="lg" className="mt-1.5" />
    </main>
  );
}
