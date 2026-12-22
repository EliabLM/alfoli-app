import { cookies } from 'next/headers';
import { purgeDate } from '@/domain/church-details';
import { localDate, longDayLabel } from '@/domain/time';
import { isSidebarOpen, SIDEBAR_COOKIE } from '@/lib/sidebar-state';
import { statusScreenExtras } from '@/server/church-status-screen';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { buildId } from '@/server/build-id';
import { getEnabledFlags } from '@/server/page-flags';
import { BottomBar } from './app-nav';
import { ChurchStatusScreen } from './church-status-screen';
import { AppSidebar } from './app-sidebar';
import { UnsavedDistributionProvider } from './conciliacion/unsaved-distribution';
import { CreatedMembersProvider } from './libro/member-catalog';
import { navigationFor, ROLE_LABEL } from './navigation';
import { ConnectionBar } from './offline/connection-bar';
import { KeepSessionCopy } from './offline/keep-copy';
import { sendUnsentAction } from './offline/actions';
import { OfflineModeProvider } from './offline/offline-mode';
import { UnsentProvider } from './offline/unsent';
import { ServiceWorkerSwitch } from './offline/service-worker-switch';
import { PageShown } from './page-shown';
import { SessionRenewal } from './session-renewal';

export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { user, church } = await requireAppAccess();
  if (church && church.status !== 'ACTIVE') {
    const { withdrawnAt } = church;
    const { acceptedTexts, alfoliEmail, excelDelivered } = await statusScreenExtras(getDb(), user.id);
    return (
      <ChurchStatusScreen
        status={church.status}
        churchName={church.name}
        registeredOn={longDayLabel(localDate(church.createdAt))}
        withdrawnOn={withdrawnAt && longDayLabel(localDate(withdrawnAt))}
        purgeOn={withdrawnAt && longDayLabel(purgeDate(withdrawnAt))}
        acceptedTexts={acceptedTexts}
        alfoliEmail={alfoliEmail}
        excelDelivered={excelDelivered}
      />
    );
  }
  const enabled = await getEnabledFlags();
  const { tabs, more } = navigationFor(church?.role ?? null, enabled);
  const sidebarOpen = isSidebarOpen((await cookies()).get(SIDEBAR_COOKIE)?.value);
  const offline = Boolean(church) && enabled.has('offline-mode');
  const owner = church ? `${church.id}:${user.id}` : undefined;
  const appVersion = buildId();

  return (
    <OfflineModeProvider enabled={offline} owner={owner} appVersion={appVersion}>
      <UnsentProvider send={sendUnsentAction}>
        <ServiceWorkerSwitch enabled={offline} />
        {offline && church && (
          <KeepSessionCopy session={{ churchName: church.name, user: { name: user.name, email: user.email }, role: church.role, tabs, more, appVersion }} />
        )}
        <div className="md:flex md:min-h-dvh print:block print:min-h-0">
          <PageShown renderedAt={Date.now()} />
          <SessionRenewal />
          <div className="contents print:hidden">
            <AppSidebar
              defaultOpen={sidebarOpen}
              churchName={church?.name ?? null}
              user={{ name: user.name, email: user.email }}
              roleLabel={church ? ROLE_LABEL[church.role] : null}
              items={[...tabs, ...more]}
            />
          </div>
          <div className="min-w-0 flex-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0 print:pb-0">
            <ConnectionBar />
            <CreatedMembersProvider>
              <UnsavedDistributionProvider owner={`${church?.id}:${user.id}`}>{children}</UnsavedDistributionProvider>
            </CreatedMembersProvider>
          </div>
          <div className="contents print:hidden">
            <BottomBar tabs={tabs} more={more} />
          </div>
        </div>
      </UnsentProvider>
    </OfflineModeProvider>
  );
}
