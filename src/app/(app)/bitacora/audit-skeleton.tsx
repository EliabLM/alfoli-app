import { Card } from '@/components/ui/card';
import { BackLink } from './back-link';

const WIDTHS = ['w-[70%]', 'w-[56%]', 'w-[80%]', 'w-[62%]', 'w-[74%]', 'w-[58%]'];

/** The shape of the list, with no spinner of page: the heading and the back link are already real. */
export function AuditSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando la bitácora" className="flex flex-col gap-4 md:gap-5">
      <header className="flex items-center gap-1">
        <BackLink href="/mas" label="Volver a Más" />
        <h1 className="text-[28px] leading-[34px] font-semibold md:text-[32px] md:leading-10">Bitácora</h1>
      </header>
      <div className="flex flex-col gap-2">
        <div className="h-2.5 w-24 animate-pulse rounded bg-muted" />
        <Card className="divide-y divide-secondary px-3.5">
          {WIDTHS.map((width, index) => (
            <div key={index} className="flex items-center gap-3 py-3">
              <div className="size-9 flex-none animate-pulse rounded-[10px] bg-secondary" />
              <div className="flex flex-1 flex-col gap-1.5">
                <div className={`h-3 animate-pulse rounded bg-secondary ${width}`} />
                <div className="h-2.5 w-1/2 animate-pulse rounded bg-secondary" />
              </div>
              <div className="h-2.5 w-11 animate-pulse rounded bg-secondary" />
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}
