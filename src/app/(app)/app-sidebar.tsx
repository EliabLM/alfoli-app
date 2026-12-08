'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CircleUserRound, LogOut } from 'lucide-react';
import { BrandMark } from '@/components/brand-mark';
import { Initials } from '@/components/initials';
import { ThemeSwitcher, useThemeCycle } from '@/components/theme';
import { Sidebar, SidebarProvider, SidebarTooltip, SidebarTrigger, useSidebar } from '@/components/ui/sidebar';
import { cn } from '@/lib/utils';
import { SideMenu } from './app-nav';
import { isActive, PROFILE_HREF, type NavItem } from './navigation';
import { useSignOut } from './sign-out-button';

type AppSidebarProps = {
  /** Read by the server from this device's cookie: visible the first time. */
  defaultOpen: boolean;
  churchName: string | null;
  user: { name: string; email: string };
  roleLabel: string | null;
  items: NavItem[];
};

/** The side menu of a desktop (spec #78): the A, the sections and the user's foot. */
export function AppSidebar({ defaultOpen, churchName, user, roleLabel, items }: AppSidebarProps) {
  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <Sidebar aria-label="Menú">
        <Header churchName={churchName} />
        <SideMenu items={items} />
        <Foot user={user} roleLabel={roleLabel} />
      </Sidebar>
    </SidebarProvider>
  );
}

const LOGO_LINK = 'flex items-center gap-2.5 rounded-[9px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40';

/** Visible: the A, the name and the church, with the panel button at the right. Hidden: the A over the panel button. */
function Header({ churchName }: { churchName: string | null }) {
  const { open } = useSidebar();

  if (!open) {
    return (
      <div className="flex flex-col items-center gap-2 pb-4">
        <Link href="/" className={LOGO_LINK}>
          <BrandMark className="size-9 rounded-[9px]" />
          <span className="sr-only">Alfolí</span>
        </Link>
        <SidebarTrigger />
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5 pb-4 pl-1">
      <Link href="/" className={`${LOGO_LINK} min-w-0 flex-1`}>
        <BrandMark className="size-9 rounded-[9px]" />
        <span className="flex min-w-0 flex-col">
          <span className="font-serif text-xl leading-6 font-bold">Alfolí</span>
          {churchName && <span className="text-xs break-words text-muted-foreground">{churchName}</span>}
        </span>
      </Link>
      <SidebarTrigger />
    </div>
  );
}

const FOOT_ICON_BUTTON =
  'flex size-11 flex-none items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40';

/**
 * Visible: the user (initials, name, role and email), then Perfil, Tema and
 * Cerrar sesión, always in sight. Hidden: the initials, which open Perfil, the
 * theme as an icon that moves on to the next one, and the sign out icon, each
 * named on hover.
 */
function Foot({ user, roleLabel }: { user: { name: string; email: string }; roleLabel: string | null }) {
  const { open } = useSidebar();
  const signOut = useSignOut();
  const theme = useThemeCycle();
  const onProfile = isActive(usePathname(), PROFILE_HREF);
  const current = onProfile ? 'page' : undefined;

  return (
    <div role="group" aria-label="Usuario" className="mt-auto flex flex-col gap-2.5 border-t border-border pt-3">
      {open ? (
        <>
          <div className="flex items-center gap-2.5 px-1">
            <Initials name={user.name} />
            <div className="flex min-w-0 flex-col gap-px">
              <span className="text-sm font-semibold break-words">{user.name}</span>
              {roleLabel && <span className="text-xs text-muted-foreground">{roleLabel}</span>}
              <span className="text-xs [overflow-wrap:anywhere] text-muted-foreground">{user.email}</span>
            </div>
          </div>
          <Link
            href={PROFILE_HREF}
            aria-current={current}
            className={cn(
              'flex h-10 items-center gap-2.5 rounded-[10px] px-2.5 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
              onProfile ? 'bg-accent font-semibold text-accent-foreground' : 'font-medium text-foreground hover:bg-secondary',
            )}
          >
            <CircleUserRound aria-hidden="true" className="size-[18px]" />
            Perfil
          </Link>
          <ThemeSwitcher compact />
          <button
            type="button"
            onClick={signOut}
            className="flex h-10 items-center gap-2.5 rounded-[10px] px-2.5 text-sm font-medium text-foreground outline-none hover:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring/40"
          >
            <LogOut aria-hidden="true" className="size-[18px]" />
            Cerrar sesión
          </button>
        </>
      ) : (
        <div className="flex flex-col items-center gap-1.5">
          <SidebarTooltip label={`Perfil · ${user.name}`}>
            <Link
              href={PROFILE_HREF}
              aria-label="Perfil"
              aria-current={current}
              className={cn(
                'my-0.5 flex rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
                onProfile && 'ring-2 ring-ring ring-offset-2 ring-offset-card',
              )}
            >
              <Initials name={user.name} />
            </Link>
          </SidebarTooltip>
          <SidebarTooltip label={`Tema: ${theme.current} · clic para ${theme.next}`}>
            <button type="button" aria-label={`Tema: ${theme.current}. Cambiar a ${theme.next}`} onClick={theme.cycle} className={FOOT_ICON_BUTTON}>
              <theme.icon aria-hidden="true" className="size-5" />
            </button>
          </SidebarTooltip>
          <SidebarTooltip label="Cerrar sesión">
            <button type="button" aria-label="Cerrar sesión" onClick={signOut} className={FOOT_ICON_BUTTON}>
              <LogOut aria-hidden="true" className="size-5" />
            </button>
          </SidebarTooltip>
        </div>
      )}
    </div>
  );
}
