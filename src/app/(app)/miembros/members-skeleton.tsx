import { Card } from '@/components/ui/card';

const WIDTHS = ['w-3/5', 'w-1/2', 'w-2/3', 'w-[55%]', 'w-[65%]', 'w-1/2', 'w-3/5'];

/** Miembros while the list loads (Design, "Cargando"): the shape of the list, with the search ready to touch. */
export function MembersSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando los miembros" className="flex flex-col gap-4 md:gap-5">
      <header className="flex flex-col gap-1">
        <div className="h-4 w-40 animate-pulse rounded bg-muted md:hidden" />
        <h1 className="text-[28px] leading-[34px] font-semibold md:text-[32px] md:leading-10">Miembros</h1>
      </header>
      <div className="flex h-12 items-center rounded-lg border border-input bg-card px-3 text-base text-muted-foreground md:h-11 md:max-w-sm">
        Buscar por nombre o apellido
      </div>
      <Card className="divide-y divide-secondary">
        {WIDTHS.map((width, index) => (
          <div key={index} className="flex min-h-16 items-center gap-3 p-2.5">
            <div className="size-10 flex-none animate-pulse rounded-full bg-muted" />
            <div className="flex flex-1 flex-col gap-2">
              <div className={`h-3.5 animate-pulse rounded bg-muted ${width}`} />
              <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
            </div>
          </div>
        ))}
      </Card>
    </div>
  );
}
