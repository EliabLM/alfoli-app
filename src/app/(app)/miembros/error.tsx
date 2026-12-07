'use client';

import { WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

/** The members did not load: no connection or a server failure. Nothing that was saved is lost. */
export default function MembersError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 pt-4 pb-24 md:px-8 md:pt-7">
      <h1 className="text-[28px] leading-[34px] font-semibold md:text-[32px] md:leading-10">Miembros</h1>
      <Card className="mx-auto flex w-full max-w-md flex-col items-center gap-3 px-5 py-8 text-center">
        <div className="flex size-14 items-center justify-center rounded-2xl bg-destructive-soft text-destructive">
          <WifiOff aria-hidden="true" className="size-7" />
        </div>
        <h2 className="text-[22px] font-semibold">No pudimos cargar los miembros</h2>
        <p className="text-[15px] leading-normal text-muted-foreground">
          Revise la conexión a internet e intente de nuevo. Lo que ya guardó sigue ahí.
        </p>
        <Button variant="outline" size="lg" className="mt-2 w-full" onClick={reset}>
          Intentar de nuevo
        </Button>
      </Card>
    </main>
  );
}
