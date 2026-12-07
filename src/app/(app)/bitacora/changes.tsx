import type { Change } from '@/domain/audit';

/** Laptop: DATO · ANTES · DESPUÉS inside the row. A new thing has nothing before: a dash. */
export function ChangesTable({ changes }: { changes: Change[] }) {
  return (
    <div className="overflow-hidden rounded-[10px] border border-border bg-background">
      <div className="grid grid-cols-3 gap-2 border-b border-border px-3 py-2 text-[11px] font-semibold tracking-[0.04em] text-muted-foreground">
        <span>DATO</span>
        <span>ANTES</span>
        <span className="text-primary">DESPUÉS</span>
      </div>
      <ul>
        {changes.map((change) => (
          <li key={change.field} className="grid grid-cols-3 gap-2 px-3 py-2 text-sm">
            <span className="text-muted-foreground">{change.field}</span>
            <span className={change.before === null ? 'text-muted-foreground' : 'text-muted-foreground line-through'}>{change.before ?? '—'}</span>
            <b className="font-semibold break-words">{change.after ?? '—'}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}
