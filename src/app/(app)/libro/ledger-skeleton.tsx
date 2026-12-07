import { Card } from '@/components/ui/card';

const WIDTHS = ['w-[70%]', 'w-[55%]', 'w-[80%]', 'w-[62%]', 'w-[74%]'];
const bar = 'animate-pulse rounded-md bg-muted';

/**
 * The book while it loads (Design, "Cargando"): the shape of the real page,
 * with no spinner. The balances are a card on a phone and two on a desktop;
 * the entries are a list on a phone and a table on a desktop.
 */
export function LedgerSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando el libro" className="flex flex-col gap-4 md:gap-5">
      <header className="flex flex-col gap-0.5 md:gap-1">
        <div className={`${bar} h-4 w-40 md:hidden`} />
        <h1 className="text-[28px] leading-[34px] font-semibold md:text-[32px] md:leading-10">Libro</h1>
        <div className={`${bar} mt-1 h-3.5 w-64 max-w-full`} />
      </header>

      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:gap-4">
        <Card className="flex flex-col gap-3 p-4 md:flex-[3_1_520px]">
          <div className={`${bar} h-3 w-28`} />
          <div className={`${bar} h-8 w-52`} />
          <div className="h-[52px] rounded-xl bg-secondary md:hidden" />
          <div className="grid grid-cols-2 gap-2 md:grid-cols-[repeat(auto-fill,minmax(150px,1fr))] md:gap-2.5">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="h-[58px] rounded-xl bg-secondary" />
            ))}
          </div>
        </Card>
        <Card className="hidden flex-col gap-3 p-4 md:flex md:flex-[1_1_260px]">
          <div className={`${bar} h-4 w-36`} />
          <div className="grid grid-cols-2 gap-2.5">
            {[0, 1].map((index) => (
              <div key={index} className="h-[58px] rounded-xl bg-secondary" />
            ))}
          </div>
        </Card>
      </div>

      <Card className="px-3.5 py-1">
        {WIDTHS.map((width, index) => (
          <div key={index} className="flex items-center gap-3 border-t border-secondary py-3 first:border-t-0">
            <div className={`${bar} size-10 shrink-0 rounded-[10px]`} />
            <div className="flex flex-1 flex-col gap-1.5">
              <div className={`${bar} h-3 ${width}`} />
              <div className={`${bar} h-2.5 w-[45%]`} />
            </div>
            <div className={`${bar} h-3 w-[72px]`} />
          </div>
        ))}
      </Card>
    </div>
  );
}
