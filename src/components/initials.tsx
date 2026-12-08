import { initialsOf } from '@/domain/user-name';
import { cn } from '@/lib/utils';

/** The circle with the initials of a user. The name is written or announced next to it. */
export function Initials({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-9 flex-none items-center justify-center rounded-full bg-accent text-[13px] font-bold text-accent-foreground',
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  );
}
