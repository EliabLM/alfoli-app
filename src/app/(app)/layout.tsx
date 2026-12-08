import { cookies } from 'next/headers';
import { isSidebarOpen, SIDEBAR_COOKIE } from '@/lib/sidebar-state';
import { requireAppAccess } from '@/server/current';
import { BottomBar } from './app-nav';
import { AppSidebar } from './app-sidebar';
import { CreatedMembersProvider } from './libro/member-catalog';
import { navigationFor, ROLE_LABEL } from './navigation';

/**
 * Every page of the app lives in this group and inherits the gate: signed in,
 * and the treasurer has accepted the privacy notice. /login and /privacidad
 * stay outside so the redirects do not loop. Server actions are not covered
 * by a layout: each one that writes checks the notice itself.
 *
 * The group's layout also draws the navigation: bottom bar on a phone, side
 * menu on a desktop (sections by role in ./navigation.ts). The side menu is
 * drawn visible or hidden as this device left it.
 */
export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { user, church } = await requireAppAccess();
  const { tabs, more } = navigationFor(church?.role ?? null);
  const sidebarOpen = isSidebarOpen((await cookies()).get(SIDEBAR_COOKIE)?.value);

  return (
    <div className="md:flex md:min-h-dvh">
      <AppSidebar
        defaultOpen={sidebarOpen}
        churchName={church?.name ?? null}
        user={{ name: user.name, email: user.email }}
        roleLabel={church ? ROLE_LABEL[church.role] : null}
        items={[...tabs, ...more]}
      />
      <div className="min-w-0 flex-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
        <CreatedMembersProvider>{children}</CreatedMembersProvider>
      </div>
      <BottomBar tabs={tabs} more={more} />
    </div>
  );
}
