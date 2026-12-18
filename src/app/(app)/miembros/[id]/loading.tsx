import { cn } from '@/lib/utils';
import { skeletonClassName } from '../../load-state';

export default function MemberHistoryLoading() {
  return (
    <main
      aria-busy="true"
      aria-label="Cargando el historial del miembro"
      className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 pt-4 pb-40 md:gap-5 md:px-8 md:pt-7 md:pb-12"
    >
      <div className={cn('h-11 w-44', skeletonClassName)} />
      <div className="flex items-center gap-3 md:gap-4">
        <div className={cn('size-12 flex-none rounded-full md:size-14', skeletonClassName)} />
        <div className="flex flex-1 flex-col gap-2">
          <div className={cn('h-8 w-1/2', skeletonClassName)} />
          <div className={cn('h-4 w-1/3', skeletonClassName)} />
        </div>
      </div>
      {[0, 1, 2, 3].map((line) => (
        <div key={line} className={cn('h-20 rounded-xl', skeletonClassName)} />
      ))}
    </main>
  );
}
