'use client';

import Link from 'next/link';
import { BrandMark } from '@/components/brand-mark';
import { ThemeSwitcher } from '@/components/theme';
import { Sidebar, SidebarProvider, SidebarTrigger, useSidebar } from '@/components/ui/sidebar';
import { SideMenu } from './app-nav';
import type { NavItem } from './navigation';
import { SignOutButton } from './sign-out-button';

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

function Foot({ user, roleLabel }: { user: { name: string; email: string }; roleLabel: string | null }) {
  const { open } = useSidebar();
  if (!open) return null;
  return (
    <div className="mt-auto flex flex-col gap-3 border-t border-border px-2 pt-3">
      <div className="flex flex-col">
        <span className="text-sm font-semibold break-words">{user.name}</span>
        {roleLabel && <span className="text-xs text-muted-foreground">{roleLabel}</span>}
      </div>
      <div className="-mx-1">
        <ThemeSwitcher compact />
      </div>
      <SignOutButton />
    </div>
  );
}
