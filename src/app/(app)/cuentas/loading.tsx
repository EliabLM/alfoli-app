import { cn } from '@/lib/utils';
import { skeletonClassName } from '../load-state';

/** Cuentas while it loads (Design, "Cargando"). */
export default function AccountsLoading() {
  return (
    <main aria-busy="true" aria-label="Cargando" className="mx-auto flex max-w-[1240px] flex-col gap-3.5 px-4 pt-4 pb-40 md:px-8 md:pt-7">
      <div className={cn('h-10 w-60', skeletonClassName)} />
      <div className={cn('h-36 rounded-2xl', skeletonClassName)} />
      {[0, 1, 2].map((line) => (
        <div key={line} className={cn('h-14', skeletonClassName)} />
      ))}
    </main>
  );
}
