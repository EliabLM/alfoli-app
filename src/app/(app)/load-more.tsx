import { CircleAlert, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { MoreStatus } from './use-pages';

export type Noun = readonly [one: string, many: string];

export const countOf = (count: number, [one, many]: Noun): string => `${count} ${count === 1 ? one : many}`;

export const shownOf = (shown: number, total: number, noun: Noun): string => (total === 0 ? 'Sin resultados' : `${shown} de ${countOf(total, noun)}`);

export const gapNote = (skipped: number, noun: Noun): string => `Entre los de arriba y el que guardó hay ${countOf(skipped, noun)} sin cargar.`;

export function LoadMore({
  shown,
  total,
  noun,
  filtered,
  status,
  onMore,
  className,
}: {
  shown: number;
  total: number;
  noun: Noun;
  filtered: boolean;
  status: MoreStatus;
  onMore: () => void;
  className?: string;
}) {
  if (total === 0) return null;
  const note = 'text-sm text-muted-foreground';
  return (
    <div className={cn('flex flex-col items-center gap-3', className)}>
      {shown >= total ? (
        <p className={note}>
          {countOf(total, noun)}
          {filtered ? ' con estos filtros.' : '. No hay más.'}
        </p>
      ) : (
        <>
          {status === 'failed' ? (
            <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
              <CircleAlert aria-hidden="true" className="size-4 flex-none" />
              No pudimos cargar más {noun[1]}. Intente de nuevo.
            </p>
          ) : (
            <p role="status" className={note}>
              {shownOf(shown, total, noun)}
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={status === 'loading'}
            aria-busy={status === 'loading'}
            onClick={onMore}
            className="w-full max-w-[360px]"
          >
            {status === 'loading' && <Loader2 aria-hidden="true" className="animate-spin" />}
            {status === 'loading' ? 'Cargando…' : status === 'failed' ? 'Intentar de nuevo' : 'Cargar más'}
          </Button>
        </>
      )}
    </div>
  );
}
