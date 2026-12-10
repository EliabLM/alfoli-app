'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Banknote, BookOpen, ClipboardCheck, History, FileText, House, Landmark, Menu, Tags, Users, UsersRound, Wallet, type LucideIcon } from 'lucide-react';
import { SidebarTooltip, useSidebar } from '@/components/ui/sidebar';
import { cn } from '@/lib/utils';
import { isActive, MORE_HREF, PROFILE_HREF, type NavIcon, type NavItem } from './navigation';

export const ICONS: Record<NavIcon, LucideIcon> = {
  home: House,
  ledger: BookOpen,
  reconcile: ClipboardCheck,
  minutes: FileText,
  members: Users,
  funds: Wallet,
  accounts: Banknote,
  ministries: Landmark,
  'line-items': Tags,
  team: UsersRound,
  audit: History,
};

export function NavIconOf({ icon, className }: { icon: NavIcon; className?: string }) {
  const Icon = ICONS[icon];
  return <Icon aria-hidden="true" className={className} />;
}

/** Phone: fixed bar at the bottom. Hidden from `md` up, where the side menu takes over. */
/** Más is always the last tab: it holds the profile, `more` and the sign out. */
export function BottomBar({ tabs, more }: { tabs: NavItem[]; more: NavItem[] }) {
  const pathname = usePathname();
  const items = [
    ...tabs.map((tab) => ({ ...tab, active: isActive(pathname, tab.href) })),
    {
      href: MORE_HREF,
      label: 'Más',
      icon: null,
      active: [MORE_HREF, PROFILE_HREF, ...more.map((item) => item.href)].some((href) => isActive(pathname, href)),
    },
  ];

  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-10 grid h-[calc(4.5rem+env(safe-area-inset-bottom))] border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.active ? 'page' : undefined}
          className={cn(
            'flex flex-col items-center justify-center gap-1 text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
            item.active ? 'font-semibold text-primary' : 'text-muted-foreground',
          )}
        >
          {item.icon ? <NavIconOf icon={item.icon} className="size-[22px]" /> : <Menu aria-hidden="true" className="size-[22px]" />}
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

/**
 * Desktop: side menu with the same sections, all of them in sight. Hidden, it
 * keeps only the icons; each link keeps its name for screen readers and
 * shows it in a tooltip.
 */
export function SideMenu({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const { open } = useSidebar();
  return (
    <nav aria-label="Principal" className="flex flex-col gap-1">
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <SidebarTooltip key={item.href} label={item.label}>
          <Link
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex h-11 flex-none items-center gap-3 rounded-lg text-[15px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
              open ? 'px-3' : 'mx-auto w-11 justify-center',
              active ? 'bg-accent font-semibold text-accent-foreground' : 'text-foreground hover:bg-secondary',
            )}
          >
            <NavIconOf icon={item.icon} className="size-5 flex-none" />
            <span className={open ? undefined : 'sr-only'}>{item.label}</span>
          </Link>
          </SidebarTooltip>
        );
      })}
    </nav>
  );
}
