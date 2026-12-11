import { cn } from '@/lib/utils';
import { skeletonClassName } from '../load-state';

/** The home page while it loads (Design, «Cargando»). */
export default function HomeLoading() {
  return (
    <main className="mx-auto flex max-w-[1120px] flex-col gap-3.5 px-4 pt-4 pb-6 md:gap-5 md:px-10 md:pt-8 md:pb-14">
      <div aria-busy="true" aria-label="Cargando el inicio" className="grid gap-3.5 md:grid-cols-2 md:gap-5">
        <div className={cn(skeletonClassName, 'h-[200px] rounded-2xl')} />
        <div className={cn(skeletonClassName, 'h-[220px] rounded-2xl')} />
      </div>
    </main>
  );
}
