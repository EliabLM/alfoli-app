import { Clock } from 'lucide-react';

export function CopyTime({ label }: { label: string }) {
  return (
    <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground md:text-sm">
      <Clock aria-hidden="true" className="size-3.5 flex-none" />
      {label}
    </p>
  );
}
