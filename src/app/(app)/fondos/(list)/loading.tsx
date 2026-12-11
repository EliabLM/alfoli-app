import { cn } from '@/lib/utils';
import { skeletonClassName } from '../../load-state';

/** Fondos while it loads (Design, "Cargando"). In its own route group, so the ledger of a fund does not show it. */
export default function FundsLoading() {
  return (
    <main aria-busy="true" aria-label="Cargando los fondos" className="mx-auto flex max-w-[960px] flex-col gap-3.5 px-4 pt-4 pb-40 md:px-8 md:pt-7">
      <div className={cn('h-11 w-40', skeletonClassName)} />
      <div className={cn('h-[46px] rounded-xl', skeletonClassName)} />
      {[0, 1].map((card) => (
        <div key={card} className={cn('h-48 rounded-2xl', skeletonClassName)} />
      ))}
    </main>
  );
}
