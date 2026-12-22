import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { queryFromPage } from '@/domain/query-filters';
import { localDate } from '@/domain/time';
import { Card } from '@/components/ui/card';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getAuditEntry } from '@/server/treasury';
import { BackLink } from '../back-link';
import { toAuditItem } from '../items';
import { OfflineNote } from '../offline-note';

export const metadata: Metadata = { title: 'Bitácora' };

export default async function AuditEntryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = queryFromPage(await searchParams);
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const row = await getAuditEntry(getDb(), current.user.id, id);
  if (!row) notFound();
  const item = toAuditItem(row, localDate(new Date()));
  const isNew = item.changes.length > 0 && item.changes.every((change) => change.before === null);
  const plain = item.reversal ?? (isNew ? item.changes : null);

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 pt-2 pb-8 md:px-8 md:pt-7">
      <header className="flex items-center gap-1">
        <BackLink href={query ? `/bitacora?${query}` : '/bitacora'} label="Volver a la bitácora" />
        <h1 className="text-[22px] leading-7 font-semibold md:text-[28px] md:leading-[34px]">{item.title}</h1>
      </header>

      <div className="flex flex-col gap-1">
        <span className="text-[15px]">
          <b>{item.who}</b>
          {item.role && ` · ${item.role}`}
        </span>
        <span className="text-sm text-muted-foreground tabular-nums">
          {item.dayText} · {item.time}
        </span>
        {item.offline && <OfflineNote note={item.offline} />}
      </div>

      <div className="flex flex-col gap-0.5 rounded-xl border border-border bg-background px-3.5 py-3">
        <span className="text-[13px] text-muted-foreground">{item.subject}</span>
        <b className="text-[15px] break-words">{item.what}</b>
        {item.inLedger && (
          <Link href="/libro" className="flex min-h-8 items-center text-sm font-semibold text-primary hover:underline">
            Ver en el libro
          </Link>
        )}
      </div>

      {item.changes.length === 0 ? (
        <p className="text-sm text-muted-foreground">Esta entrada no guardó datos que mostrar.</p>
      ) : plain ? (
        <Card asChild className="divide-y divide-border px-3.5 py-1">
          <ul>
            {plain.map((change) => (
              <li key={change.field} className="flex justify-between gap-3 py-2.5 text-sm">
                <span className="text-muted-foreground">{change.field}</span>
                <b className="text-right font-semibold break-words">{change.after}</b>
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <>
          <Card asChild className="divide-y divide-border overflow-hidden">
            <ul>
              {item.changes.map((change) => (
                <li key={change.field} className="flex flex-col gap-2 px-3.5 py-3">
                  <span className="text-[13px] font-semibold text-muted-foreground">{change.field}</span>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-[11px] font-semibold tracking-[0.04em] text-muted-foreground">ANTES</span>
                      <span className="text-[15px] break-words text-muted-foreground tabular-nums line-through">{change.before ?? '—'}</span>
                    </div>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-[11px] font-semibold tracking-[0.04em] text-primary">DESPUÉS</span>
                      <b className="text-[15px] font-semibold break-words tabular-nums">{change.after ?? '—'}</b>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          <span className="text-[13px] text-muted-foreground">Los demás datos no cambiaron.</span>
        </>
      )}
    </main>
  );
}
