'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { CloudOff } from 'lucide-react';
import { fundFiltersToQuery, readFundFilters } from '@/domain/fund-ledger-filters';
import { filtersToQuery, readFilters } from '@/domain/ledger-filters';
import { copyTimeLabel } from '@/domain/saved-copy';
import { dayLabel, localDate } from '@/domain/time';
import { Button } from '@/components/ui/button';
import { ClosedList } from '../conciliacion/closed-list';
import { MinutesView } from '../conciliacion/[id]/minutes-view';
import { ReconciliationView } from '../conciliacion/reconciliation-view';
import { HomeView } from '../(home)/home-view';
import { BottomBar } from '../app-nav';
import { AppSidebar } from '../app-sidebar';
import { FundLedgerView } from '../fondos/[id]/fund-ledger-view';
import { LedgerView } from '../libro/ledger-view';
import { CreatedMembersProvider } from '../libro/member-catalog';
import { ROLE_LABEL } from '../navigation';
import type { FormState } from '../form-state';
import type { PrintOutcome } from '../print-outcome';
import type { PagesRequest } from '../use-pages';
import { ConnectionBar } from './connection-bar';
import { NEEDS_CONNECTION } from './needs-connection';
import { OfflineModeProvider } from './offline-mode';
import { readSavedCopy, type SavedCopy, type SavedFund, type SavedLedger, type SavedMeeting, type SavedSession } from './saved-copy-store';
import { savedFundBook } from './saved-fund';
import { savedLedgerBook } from './saved-ledger';
import { UnsentProvider } from './unsent';
import { UnsentList } from './unsent-list';
import { UNSENT_HREF } from './unsent-path';

const HOME = '/';

const HEALTH = '/api/health';

const printNeedsConnection = async (): Promise<PrintOutcome> => ({ state: 'error', message: NEEDS_CONNECTION });
const LEDGER = '/libro';

const RECONCILIATION = '/conciliacion';

const MINUTES_PATH = /^\/conciliacion\/([^/]+)$/;

const FUND_PATH = /^\/fondos\/([^/]+)$/;

const needsConnection = async (): Promise<FormState> => ({ error: NEEDS_CONNECTION, done: 0 });

function Missing({ title, text }: { title: string; text: string }) {
  return (
    <main className="mx-auto flex max-w-md flex-col items-center gap-3 px-5 py-16 text-center">
      <div className="flex size-14 items-center justify-center rounded-2xl bg-warning-soft text-warning">
        <CloudOff aria-hidden="true" className="size-7" />
      </div>
      <h1 className="text-[22px] font-semibold">{title}</h1>
      <p className="text-[15px] leading-normal text-muted-foreground">{text}</p>
    </main>
  );
}

function NeedsConnectionScreen() {
  return (
    <main className="mx-auto flex max-w-md flex-col items-center gap-3 px-5 py-16 text-center">
      <div className="flex size-14 items-center justify-center rounded-2xl bg-warning-soft text-warning">
        <CloudOff aria-hidden="true" className="size-7" />
      </div>
      <h1 className="text-[22px] font-semibold">Esta pantalla necesita conexión</h1>
      <p className="text-[15px] leading-normal text-muted-foreground">Sin conexión puede consultar el Inicio, el Libro y la Conciliación, con la Copia guardada.</p>
      <div className="mt-2 flex w-full gap-2">
        <Button asChild variant="outline" className="flex-1">
          <Link href={HOME}>Inicio</Link>
        </Button>
        <Button asChild className="flex-1">
          <Link href={LEDGER}>Libro</Link>
        </Button>
      </div>
    </main>
  );
}

function OfflineLedger({ ledger, session, now }: { ledger: SavedLedger; session: SavedSession; now: Date }) {
  const { savedAt, lastReconciliation, canWrite, funds, ministries, lineItems, members, incomeDate, downloadable } = ledger;
  const params = useSearchParams();
  const load = useCallback(async (request: PagesRequest) => savedLedgerBook(ledger, [], request), [ledger]);
  const [initialBook] = useState(() => savedLedgerBook(ledger, [], { query: filtersToQuery(readFilters(params)) }));
  return (
    <LedgerView
      churchName={session.churchName}
      lastReconciliation={lastReconciliation}
      canWrite={canWrite}
      initialBook={initialBook}
      funds={funds}
      ministries={ministries}
      lineItems={lineItems}
      members={members}
      today={localDate(now)}
      incomeDate={incomeDate}
      load={load}
      downloadable={downloadable}
      print={downloadable ? printNeedsConnection : undefined}
      copyTime={copyTimeLabel(savedAt, now)}
    />
  );
}

function OfflineFundLedger({ saved, now }: { saved: SavedFund; now: Date }) {
  const params = useSearchParams();
  const load = useCallback(async (request: PagesRequest) => savedFundBook(saved, [], request), [saved]);
  const [initial] = useState(() => savedFundBook(saved, [], { query: fundFiltersToQuery(readFundFilters(params)) }));
  return (
    <FundLedgerView
      fund={saved.fund}
      initial={initial}
      load={load}
      canWrite={saved.canWrite}
      today={localDate(now)}
      actions={{ record: needsConnection, edit: needsConnection, remove: needsConnection }}
    />
  );
}

function OfflineReconciliation({ saved, closed, now }: { saved: SavedMeeting; closed: SavedCopy['closed']; now: Date }) {
  const load = useCallback(async () => saved.meeting, [saved]);
  const loadClosed = useCallback(async () => closed!, [closed]);
  return (
    <ReconciliationView initial={saved.meeting} canWrite={saved.canWrite} load={load} savedAt={saved.savedAt} copyTime={copyTimeLabel(saved.savedAt, now)}>
      {closed && <ClosedList today={localDate(now)} initial={closed} load={loadClosed} />}
    </ReconciliationView>
  );
}

function Screen({ copy, session }: { copy: SavedCopy; session: SavedSession }) {
  const pathname = usePathname();
  const now = useMemo(() => new Date(), []);
  if (pathname === HOME) {
    if (!copy.home) return <Missing title="Sin conexión" text="Este dispositivo no guardó el Inicio. Ábralo con conexión para tenerlo sin ella." />;
    return (
      <HomeView
        churchName={session.churchName}
        who={`${session.user.name} · ${ROLE_LABEL[session.role]}`}
        home={copy.home.home}
        canWrite={copy.home.canWrite}
        copyTime={copyTimeLabel(copy.home.savedAt, now)}
      />
    );
  }
  if (pathname === LEDGER) {
    if (!copy.ledger) return <Missing title="Sin conexión" text="Este dispositivo no guardó el Libro. Ábralo con conexión para tenerlo sin ella." />;
    return <OfflineLedger ledger={copy.ledger} session={session} now={now} />;
  }
  if (pathname === RECONCILIATION) {
    if (!copy.meeting) return <Missing title="Sin conexión" text="Este dispositivo no guardó la Conciliación. Ábrala con conexión para tenerla sin ella." />;
    return <OfflineReconciliation saved={copy.meeting} closed={copy.closed} now={now} />;
  }
  const minutesId = MINUTES_PATH.exec(pathname)?.[1];
  if (minutesId) {
    const saved = copy.minutes;
    if (saved?.minutes.id !== minutesId) {
      return <Missing title="Sin conexión" text="Sin conexión, este dispositivo solo tiene la última acta cerrada. Ábrala con conexión para ver esta." />;
    }
    return <MinutesView minutes={saved.minutes} churchName={session.churchName} printedOn={dayLabel(localDate(now))} copyTime={copyTimeLabel(saved.savedAt, now)} />;
  }
  if (pathname === UNSENT_HREF && session.role === 'TREASURER') {
    const { ledger } = copy;
    if (!ledger) return <Missing title="Sin conexión" text="Este dispositivo no guardó el Libro. Ábralo con conexión para corregir lo Sin enviar sin ella." />;
    return (
      <UnsentList
        funds={ledger.funds}
        accounts={ledger.book.accounts.map((account) => ({ ...account, balance: null }))}
        members={ledger.members}
        ministries={ledger.ministries}
        lineItems={ledger.lineItems}
      />
    );
  }
  const fundId = FUND_PATH.exec(pathname)?.[1];
  if (fundId) {
    const saved = copy.funds?.[fundId];
    if (!saved) return <Missing title="Sin conexión" text="Este dispositivo no guardó el libro de este fondo. Ábralo con conexión para tenerlo sin ella." />;
    return <OfflineFundLedger saved={saved} now={now} />;
  }
  return <NeedsConnectionScreen />;
}

function openHere(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = (event.target as Element | null)?.closest?.('a[href]');
  if (!(link instanceof HTMLAnchorElement) || link.target || link.origin !== window.location.origin) return;
  event.preventDefault();
  event.stopPropagation();
  if (link.href !== window.location.href) window.history.pushState(null, '', link.href);
}

export function OfflineApp() {
  const [copy, setCopy] = useState<SavedCopy | null>();
  useEffect(() => {
    readSavedCopy().then(setCopy, () => setCopy(null));
    const back = () =>
      fetch(HEALTH, { cache: 'no-store' }).then(
        (answer) => answer.ok && window.location.reload(),
        () => undefined,
      );
    window.addEventListener('online', back);
    document.addEventListener('click', openHere, true);
    return () => {
      window.removeEventListener('online', back);
      document.removeEventListener('click', openHere, true);
    };
  }, []);
  if (copy === undefined) return null;
  const session = copy?.session;
  if (!copy || !session) {
    return (
      <OfflineModeProvider enabled>
        <ConnectionBar />
        <Missing title="Sin conexión" text="Este dispositivo no tiene una Copia guardada de Alfolí. Conéctese a internet y entre para usarla sin conexión." />
      </OfflineModeProvider>
    );
  }
  return (
    <OfflineModeProvider enabled owner={copy.owner} appVersion={session.appVersion}>
      <UnsentProvider>
        <div className="md:flex md:min-h-dvh">
          <AppSidebar defaultOpen churchName={session.churchName} user={session.user} roleLabel={ROLE_LABEL[session.role]} items={[...session.tabs, ...session.more]} />
          <div className="min-w-0 flex-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
            <ConnectionBar />
            <CreatedMembersProvider>
              <Screen copy={copy} session={session} />
            </CreatedMembersProvider>
          </div>
          <BottomBar tabs={session.tabs} more={session.more} />
        </div>
      </UnsentProvider>
    </OfflineModeProvider>
  );
}
