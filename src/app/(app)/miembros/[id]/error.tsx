'use client';

import Link from 'next/link';
import { ChevronLeft, WifiOff } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { RetryButton } from '../../retry-button';

export default function MemberHistoryError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 pt-4 pb-24 md:px-8 md:pt-7">
      <Link
        href="/miembros"
        className="-ml-2 inline-flex min-h-11 items-center gap-1 self-start rounded-lg px-2 text-[15px] font-semibold text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
      >
        <ChevronLeft aria-hidden="true" className="size-5" />
        Volver a Miembros
      </Link>
      <Card className="mx-auto flex w-full max-w-md flex-col items-center gap-3 px-5 py-8 text-center">
        <div className="flex size-14 items-center justify-center rounded-2xl bg-destructive-soft text-destructive">
          <WifiOff aria-hidden="true" className="size-7" />
        </div>
        <h2 className="text-[22px] font-semibold">No pudimos cargar el historial</h2>
        <p className="text-[15px] leading-normal text-muted-foreground">
          Revise la conexión a internet e intente de nuevo. Lo que ya guardó sigue ahí.
        </p>
        <RetryButton reset={reset} size="lg" className="mt-2 w-full" />
      </Card>
    </main>
  );
}
