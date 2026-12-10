'use client';

import { Card } from '@/components/ui/card';
import { LoadFailed } from '../load-state';

/** The accounts did not load: no connection or a server failure. */
export default function AccountsError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 pt-4 pb-24 md:px-8 md:pt-7">
      <h1 className="text-[28px] leading-[34px] font-semibold md:text-[32px] md:leading-10">Cuentas</h1>
      <Card>
        <LoadFailed title="No pudimos cargar las cuentas" onRetry={reset} />
      </Card>
    </main>
  );
}
