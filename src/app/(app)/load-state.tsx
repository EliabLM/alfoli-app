import { WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { RetryButton } from './retry-button';
import type { Reloading } from './use-reloadable';

export const skeletonClassName = 'animate-pulse rounded-md bg-muted';

type Retry = { onRetry: () => void; reset?: never } | { reset: () => void; onRetry?: never };

export function LoadFailed({ title, detail, onRetry, reset, className }: { title: string; detail?: string; className?: string } & Retry) {
  return (
    <div role="alert" className={cn('flex flex-col items-center gap-2.5 px-4 py-10 text-center', className)}>
      <span className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <WifiOff aria-hidden="true" className="size-[26px]" />
      </span>
      <b className="text-[17px]">{title}</b>
      <span className="text-[15px] text-muted-foreground">
        Revise la conexión a internet e intente de nuevo.{detail && ` ${detail}`}
      </span>
      {reset ? (
        <RetryButton reset={reset} className="mt-1.5" />
      ) : (
        <Button type="button" variant="outline" className="mt-1.5" onClick={onRetry}>
          Intentar de nuevo
        </Button>
      )}
    </div>
  );
}

export function NotLoaded({
  reloading: { status, retry },
  what,
  detail,
}: {
  reloading: Reloading;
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
