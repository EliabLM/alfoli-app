import { CloudOff } from 'lucide-react';

export function OfflineNote({ note }: { note: string }) {
  return (
    <span className="flex items-start gap-1.5 text-[13px] leading-5 text-muted-foreground">
      <CloudOff aria-hidden="true" className="mt-0.5 size-3.5 flex-none" />
      {note}
    </span>
  );
}
