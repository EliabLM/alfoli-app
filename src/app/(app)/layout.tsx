import Link from 'next/link';
import { BrandMark } from '@/components/brand-mark';
import { ThemeSwitcher } from '@/components/theme';
import { requireAppAccess } from '@/server/current';
import { BottomBar, SideMenu } from './app-nav';
import { navigationFor } from './navigation';
import { SignOutButton } from './sign-out-button';

const ROLE_LABEL = { TREASURER: 'Tesorero', PASTOR: 'Pastor' } as const;

/**
 * Every page of the app lives in this group and inherits the gate: signed in,
 * and the treasurer has accepted the privacy notice. /login and /privacidad
 * stay outside so the redirects do not loop. Server actions are not covered
 * by a layout: each one that writes checks the notice itself.
 *
 * The group's layout also draws the navigation: bottom bar on a phone, side
 * menu on a desktop (sections by role in ./navigation.ts).
 */
export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { user, church } = await requireAppAccess();
  const { tabs, more } = navigationFor(church?.role ?? null);

  return (
    <div className="md:flex md:min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-62 shrink-0 flex-col gap-1 border-r border-border bg-card px-3 py-5 md:flex">
        <Link href="/" className="flex items-center gap-2.5 px-1 pb-5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40">
          <BrandMark className="size-9 rounded-[9px]" />
          <span className="flex min-w-0 flex-col">
            <span className="font-serif text-xl leading-6 font-bold">Alfolí</span>
            {church && <span className="text-xs break-words text-muted-foreground">{church.name}</span>}
          </span>
        </Link>
        <SideMenu items={[...tabs, ...more]} />
        <div className="mt-auto flex flex-col gap-3 border-t border-border px-2 pt-3">
          <div className="flex flex-col">
            <span className="text-sm font-semibold break-words">{user.name}</span>
            {church && <span className="text-xs text-muted-foreground">{ROLE_LABEL[church.role]}</span>}
          </div>
          <div className="-mx-1">
            <ThemeSwitcher compact />
          </div>
          <SignOutButton />
        </div>
      </aside>
      <div className="min-w-0 flex-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">{children}</div>
      <BottomBar tabs={tabs} more={more} />
    </div>
  );
}
