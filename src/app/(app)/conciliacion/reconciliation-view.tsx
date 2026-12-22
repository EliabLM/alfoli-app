'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert } from '@/components/ui/alert';
import { bookAmount, type Entry } from '@/domain/ledger';
import { formatPesos } from '@/domain/money';
import { skippedFortnightWarning } from '@/domain/reconciliation';
import { unsentCounts } from '@/domain/unsent';
import { closeBlock, meetingWithUnsent, planMeetingPart, type MeetingPart } from '@/domain/unsent-meeting';
import { cn } from '@/lib/utils';
import { NotLoaded } from '../load-state';
import type { FormState } from '../form-state';
import { CopyTime } from '../offline/copy-time';
import { useKeepMeetingCopy } from '../offline/keep-copy';
import { useAppVersion, useCopyOwner, useNeedsConnection, useOfflineMode, useOnline } from '../offline/offline-mode';
import { NOT_KEPT } from '../offline/record-unsent';
import { unsentEntriesOf, unsentPartsOf, useUnsent } from '../offline/unsent';
import { useReloadable } from '../use-reloadable';
import { CountSection } from './count-section';
import { DeleteReconciliation } from './delete-reconciliation';
import { DistributionSection } from './distribution-section';
import { LedgerSummaryBlock } from './ledger-summary-block';
import type { Meeting } from './load-meeting';
import { LostDistributionNotice } from './unsaved-distribution';
import { MeetingPartsProvider, OverwrittenNotices, PartMark, UnsentAmount } from './meeting-parts';
import { OpeningParts } from './opening-parts';
import { OpeningSection } from './opening-section';
import { RealMoneySection } from './real-money-section';
import { OpenReconciliation } from './open-reconciliation';
import { CloseReconciliationForm, OpenOpeningBalancesForm } from './reconciliation-forms';
import { ReconciliationSteps } from './reconciliation-steps';
import { ReconciliationTitle } from './reconciliation-title';

const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function showDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${day}-${SHORT_MONTHS[month - 1]}-${year}`;
}

function PendingTable({ entries }: { entries: Entry[] }) {
  return (
    <div className="mt-2 overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-sm">
        <thead className="bg-muted text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="px-2 py-2 sm:px-3">Fecha</th>
            <th scope="col" className="px-2 py-2 sm:px-3">Concepto</th>
            <th scope="col" className="px-2 py-2 text-right sm:px-3">Monto</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {entries.map((entry) => {
            const out = bookAmount(entry) < 0n;
            return (
              <tr key={entry.id} className="align-top">
                <td className="px-2 py-2 whitespace-nowrap tabular-nums sm:px-3">{showDate(entry.date)}</td>
                <td className="px-2 py-2 break-words sm:px-3">{entry.concept}</td>
                <td className={cn('px-2 py-2 text-right whitespace-nowrap tabular-nums sm:px-3', out && 'text-destructive')}>
                  {out ? '-' : ''}
                  {formatPesos(entry.amount)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function useOfflineMeeting(data: Meeting, canWrite: boolean, savedAt: Date | undefined, holding: boolean) {
  const enabled = useOfflineMode();
  const offline = useNeedsConnection();
  const online = useOnline();
  const owner = useCopyOwner();
  const appVersion = useAppVersion();
  const { items, sending, recordPart } = useUnsent();
  const [seenAt, setSeenAt] = useState(() => new Date());
  useEffect(() => setSeenAt(new Date()), [data]);
  useKeepMeetingCopy(data, canWrite);

  const entries = useMemo(() => unsentEntriesOf(items), [items]);
  const parts = useMemo(() => unsentPartsOf(items), [items]);
  const { copy } = data;
  const laid = enabled && copy && !data.open?.opening && (offline || entries.length > 0 || parts.length > 0);
  const laidView = useMemo(() => (laid && copy ? meetingWithUnsent(copy, entries, parts) : null), [laid, copy, entries, parts]);
  const lastView = useRef(laidView);
  if (laidView) lastView.current = laidView;
  const held = !laidView && holding ? lastView.current : null;
  const view = laidView ?? held;
  const same = view?.open && data.open?.id === view.open.id ? data.open : null;
  const open = view
    ? view.open && { openingSheet: null, ...same, ...view.open, distribution: view.open.distribution ?? same?.distribution ?? null }
    : data.open;
  const { rejected, waiting } = unsentCounts(items);
  const block = enabled ? closeBlock({ online, sending: Boolean(sending), waiting, rejected }) : null;
  const distributionSavedAt = useRef<Date | null>(null);
  const copyAt = savedAt ?? seenAt;

  const keep = useCallback(
    async (part: MeetingPart): Promise<FormState> => {
      if (!copy) return { error: NOT_KEPT, done: 0 };
      const now = new Date();
      const checked = planMeetingPart(copy, view ? view.open : meetingWithUnsent(copy, entries, parts).open, part, now);
      if (!checked.ok) return { error: checked.errors.join(' '), done: 0 };
      const target = part.part === 'OPEN' ? crypto.randomUUID() : (view?.open?.id ?? data.open?.id ?? '');
      try {
        const seen = part.part === 'DISTRIBUTION' && distributionSavedAt.current && distributionSavedAt.current > copyAt ? distributionSavedAt.current : copyAt;
        await recordPart({ kind: 'MEETING', submissionId: crypto.randomUUID(), deviceAt: now, appVersion, input: { ...part, reconciliationId: target, copyAt: seen } });
      } catch {
        return { error: NOT_KEPT, done: 0 };
      }
      return { error: null, done: Date.now(), unsent: true };
    },
    [copy, view, entries, parts, data.open, recordPart, appVersion, copyAt],
  );

  return { open, marks: laidView?.marks ?? null, keep: owner && copy && canWrite ? keep : null, block, rejected, offline, distributionSavedAt };
}

export function ReconciliationView({
  initial,
  canWrite,
  load,
  savedAt,
  copyTime,
  children,
}: {
  initial: Meeting;
  canWrite: boolean;
  load: () => Promise<Meeting>;
  savedAt?: Date;
  copyTime?: string;
  children?: ReactNode;
}) {
  const { data, status, confirmed, reload: fetchAgain, retry } = useReloadable(initial, load);
  const withoutNetwork = useNeedsConnection();
  const reload = useCallback(() => {
    if (!withoutNetwork) fetchAgain();
  }, [withoutNetwork, fetchAgain]);
  useEffect(fetchAgain, [fetchAgain]);
  const { items } = useUnsent();
  const waitingBefore = useRef(items.length);
  const shownData = useRef(data);
  shownData.current = data;
  const [heldFrom, setHeldFrom] = useState<Meeting | null>(null);
  useEffect(() => {
    if (items.length < waitingBefore.current && !withoutNetwork) {
      setHeldFrom(shownData.current);
      fetchAgain();
    }
    waitingBefore.current = items.length;
  }, [items.length, withoutNetwork, fetchAgain]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [reload]);
  const [unsaved, setUnsaved] = useState(false);
  const saveDistribution = useRef<(() => Promise<boolean>) | null>(null);
  const current = status === 'ready';
  const reloading = { status, retry, confirming: !confirmed };
  const { people, skipped, canLoadOpening } = data;
  const { open, marks, keep, block, rejected, offline, distributionSavedAt } = useOfflineMeeting(data, canWrite, savedAt, heldFrom === data);
  const others = open?.openingSheet ? open.pending.filter((entry) => entry.type !== 'OPENING_BALANCE') : [];
  const warning = canWrite ? skippedFortnightWarning(skipped) : null;

  const counting = Boolean(open && !open.openingSheet);
  const realMoney = open && (
    <RealMoneySection
      key={open.id}
      reconciliationId={open.id}
      differences={open.differences}
      canWrite={canWrite}
      reloading={reloading}
      onSaved={reload}
    />
  );
  const column = counting ? 'xl:max-w-[calc(100%-23.5rem)]' : '';

  return (
    <MeetingPartsProvider keep={keep} marks={marks} distributionSavedAt={distributionSavedAt}>
      <main className={cn('mx-auto max-w-3xl px-4 py-8', counting && 'xl:max-w-6xl 2xl:max-w-7xl')}>
        <h1 className="text-2xl font-semibold tracking-tight">Conciliación</h1>
        <p className="mt-1 text-muted-foreground">
          La reunión con los pastores cierra la quincena: se lleva todos los movimientos pendientes, sin importar su fecha.
        </p>
        {copyTime && (
          <div className="mt-2">
            <CopyTime label={copyTime} />
          </div>
        )}

        <LostDistributionNotice openId={open?.id ?? null} confirmed={confirmed && current} />
        <OverwrittenNotices />

        {warning && (
          <Alert variant="warning" className="mt-4">
            <p className="font-semibold">{warning}</p>
            <p>Lo que quedó pendiente entra en la próxima conciliación que cierre.</p>
          </Alert>
        )}

        {open ? (
          <section aria-labelledby="open-title" className="mt-6 space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p id="open-title" className="text-sm font-medium text-primary">
                  Conciliación abierta
                </p>
                <PartMark shown={marks?.opened} />
              </div>
              <ReconciliationTitle
                key={`title-${open.id}`}
                reconciliationId={open.id}
                title={open.title}
                editable={canWrite && !open.opening}
                onSaved={reload}
              />
              <PartMark shown={marks?.title} />
              <p className="text-sm text-muted-foreground">
                {open.opening && 'Primera conciliación · '}Reunión del {showDate(open.meetingDate)}
              </p>
            </div>

            {open.distribution && <ReconciliationSteps />}

            {open.openingSheet ? (
              <OpeningParts
                key={`parts-${open.id}`}
                balances={
                  <OpeningSection
                    key={`opening-${open.id}`}
                    reconciliationId={open.id}
                    meetingDate={open.meetingDate}
                    sheet={open.openingSheet}
                    canWrite={canWrite}
                    reloading={reloading}
                    onSaved={reload}
                    onUnsaved={setUnsaved}
                  />
                }
                realMoney={realMoney}
              />
            ) : (
              <>
                <LedgerSummaryBlock key={`summary-${open.id}`} summary={open.ledgerSummary} canWrite={canWrite} reloading={reloading} />
                <UnsentAmount marks={marks} />
                <CountSection
                  reconciliationId={open.id}
                  countedCash={open.countedCash}
                  summary={open.summary}
                  realMoney={realMoney}
                  canWrite={canWrite}
                  reloading={reloading}
                  onSaved={reload}
                />
              </>
            )}

            {open.distribution && (
              <DistributionSection
                key={`distribution-${open.id}`}
                reconciliationId={open.id}
                distribution={open.distribution}
                canWrite={canWrite && (!offline || keep !== null)}
                reloading={reloading}
                beforeClose={saveDistribution}
                onFundCreated={reload}
              />
            )}

            <div className={cn('space-y-4 border-t border-border pt-4', column)}>
              {others.length > 0 && (
                <div>
                  <h3 className="text-base font-semibold">
                    {!current ? 'Movimientos pendientes' : others.length === 1 ? '1 movimiento pendiente' : `${others.length} movimientos pendientes`}
                  </h3>
                  <NotLoaded reloading={reloading} what="los movimientos pendientes" />
                  {current && <PendingTable entries={others} />}
                </div>
              )}
              {!open.openingSheet && current && open.pending.length === 0 && (
                <p className="text-sm text-muted-foreground">No hay movimientos pendientes. La conciliación se puede cerrar igual.</p>
              )}

              {canWrite && <NotLoaded reloading={reloading} what="las cifras del cierre" />}
              {canWrite ? (
                <div id="cerrar" hidden={!current} className="scroll-mt-4">
                  <CloseReconciliationForm
                    key={`close-${open.id}`}
                    reconciliationId={open.id}
                    people={people}
                    attendeeIds={open.attendeeIds}
                    marked={marks?.attendees}
                    block={block}
                    rejected={rejected}
                    pendingCount={open.pending.length}
                    differences={open.differences}
                    opening={open.openingSheet ? { loaded: open.openingSheet.totals.total > 0n, unsaved } : undefined}
                    beforeClose={() => saveDistribution.current?.() ?? Promise.resolve(true)}
                  />
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">El tesorero la cierra al terminar la reunión.</p>
              )}
            </div>

            {canWrite && !open.opening && !offline && !marks?.opened && <DeleteReconciliation key={`delete-${open.id}`} reconciliationId={open.id} title={open.title} />}
          </section>
        ) : (
          <section aria-labelledby="no-open-title" className="mt-6 space-y-3 rounded-xl border border-border bg-card p-4 sm:p-5">
            <h2 id="no-open-title" className="text-lg font-semibold">
              Sin conciliación en curso
            </h2>
            {canWrite && canLoadOpening && (
              <div className="space-y-3 border-b border-border pb-4">
                <p className="text-sm text-muted-foreground">
                  ¿Va a empezar a usar Alfolí? Cargue primero los saldos que dejó la última reunión en papel: quedan cerrados como la
                  primera conciliación. Si cierra otra antes, ya no podrá cargarlos.
                </p>
                <OpenOpeningBalancesForm />
              </div>
            )}
            {canWrite ? (
              <>
                <p className="text-sm text-muted-foreground">Ábrala el día de la reunión con los pastores; la app le propone el título.</p>
                <OpenReconciliation secondary={canLoadOpening} />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">El tesorero la abre el día de la reunión.</p>
            )}
          </section>
        )}

        <div className={cn('mt-8', column)}>{children}</div>
      </main>
    </MeetingPartsProvider>
  );
}
