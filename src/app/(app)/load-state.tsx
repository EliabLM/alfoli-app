import { WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Reloading } from './use-reloadable';

/** A placeholder while something loads. */
export const skeletonClassName = 'animate-pulse rounded-md bg-muted';

/** "No cargó" of the Design: what failed and the button to ask again. It never submits the form it is in. */
export function LoadFailed({ title, detail, onRetry, className }: { title: string; detail?: string; onRetry: () => void; className?: string }) {
  return (
    <div role="alert" className={cn('flex flex-col items-center gap-2.5 px-4 py-10 text-center', className)}>
      <span className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <WifiOff aria-hidden="true" className="size-[26px]" />
      </span>
      <b className="text-[17px]">{title}</b>
      <span className="text-[15px] text-muted-foreground">
        Revise la conexión a internet e intente de nuevo.{detail && ` ${detail}`}
      </span>
      <Button type="button" variant="outline" className="mt-1.5" onClick={onRetry}>
        Intentar de nuevo
      </Button>
    </div>
  );
}

/**
 * What takes the place of a block's figures when they could not be loaded
 * again: "No cargó", or the skeleton while retrying. Nothing when they are
 * current; the block shows its figures only then (`status === 'ready'`).
 */
export function NotLoaded({
  reloading: { status, retry },
  what,
  detail,
}: {
  reloading: Reloading;
  /** As the title says it: "los saldos". */
  what: string;
  detail?: string;
}) {
  if (status === 'ready') return null;
  if (status === 'failed') return <LoadFailed title={`No pudimos cargar ${what}`} detail={detail} onRetry={retry} />;
  return (
    <div aria-busy="true" aria-label={`Cargando ${what}`} className="space-y-3">
      {['h-12', 'h-16', 'h-[52px]'].map((height) => (
        <div key={height} className={cn(height, skeletonClassName)} />
      ))}
    </div>
  );
}
