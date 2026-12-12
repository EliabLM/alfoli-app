import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { reconciliationName } from '@/domain/reconciliation';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Minutes, MinutesLink } from '@/server/treasury';

const button = cn(buttonVariants({ variant: 'outline' }), 'min-w-0 flex-1 gap-1 px-2.5 text-sm [&_svg]:size-[18px]');

function Neighbour({ to, side }: { to: MinutesLink | null; side: 'previous' | 'next' }) {
  const label = side === 'previous' ? 'Acta anterior' : 'Acta siguiente';
  const content = (
    <>
      {side === 'previous' && <ChevronLeft aria-hidden="true" />}
      {label}
      {side === 'next' && <ChevronRight aria-hidden="true" />}
    </>
  );
  if (!to) {
    return (
      <span
        role="link"
        aria-disabled="true"
        aria-label={`No hay un ${label.toLowerCase()}`}
        className={cn(button, 'pointer-events-none text-muted-foreground opacity-55')}
      >
        {content}
      </span>
    );
  }
  return (
    <Link href={`/conciliacion/${to.id}`} aria-label={`${label}: ${reconciliationName(to)}`} className={button}>
      {content}
    </Link>
  );
}

export function MinutesNav({ neighbours }: { neighbours: Minutes['neighbours'] }) {
  return (
    <nav aria-label="Otras actas" className="flex gap-2">
      <Neighbour to={neighbours.previous} side="previous" />
      <Neighbour to={neighbours.next} side="next" />
    </nav>
  );
}
