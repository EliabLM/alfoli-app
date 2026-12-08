'use client';

import * as React from 'react';
import { PanelLeft } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { SIDEBAR_COOKIE, SIDEBAR_COOKIE_MAX_AGE } from '@/lib/sidebar-state';
import { cn } from '@/lib/utils';

/**
 * The side menu of a desktop, after shadcn's Sidebar with `collapsible="icon"`,
 * cut down to what the app uses: visible (248 px) or hidden down to its icons
 * (72 px). There is no phone version: a phone keeps its bottom bar.
 */

const SIDEBAR_WIDTH = '15.5rem';
const SIDEBAR_WIDTH_ICON = '4.5rem';

type SidebarState = 'expanded' | 'collapsed';

type SidebarContextValue = {
  open: boolean;
  state: SidebarState;
  setOpen: (open: boolean) => void;
  toggleSidebar: () => void;
};

const SidebarContext = React.createContext<SidebarContextValue | null>(null);

export function useSidebar(): SidebarContextValue {
  const context = React.useContext(SidebarContext);
  if (!context) throw new Error('useSidebar must be used within a SidebarProvider.');
  return context;
}

/** `defaultOpen` is what the server read from this device's cookie. */
export function SidebarProvider({ defaultOpen = true, children }: { defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpenState] = React.useState(defaultOpen);

  const setOpen = React.useCallback((next: boolean) => {
    setOpenState(next);
    document.cookie = `${SIDEBAR_COOKIE}=${next}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}; samesite=lax`;
  }, []);

  const value = React.useMemo<SidebarContextValue>(
    () => ({ open, state: open ? 'expanded' : 'collapsed', setOpen, toggleSidebar: () => setOpen(!open) }),
    [open, setOpen],
  );

  return (
    <SidebarContext.Provider value={value}>
      <TooltipProvider delayDuration={0}>{children}</TooltipProvider>
    </SidebarContext.Provider>
  );
}

/** Only from `md` up. It stays in sight while the page scrolls. */
export function Sidebar({ className, style, children, ...props }: React.ComponentProps<'aside'>) {
  const { state } = useSidebar();
  return (
    <aside
      data-slot="sidebar"
      data-state={state}
      data-collapsible={state === 'collapsed' ? 'icon' : ''}
      style={{ '--sidebar-width': SIDEBAR_WIDTH, '--sidebar-width-icon': SIDEBAR_WIDTH_ICON, ...style } as React.CSSProperties}
      className={cn(
        'group/sidebar sticky top-0 hidden h-dvh w-(--sidebar-width) shrink-0 flex-col gap-1 overflow-x-hidden overflow-y-auto border-r border-border bg-card px-3 py-4 transition-[width] duration-200 ease-linear motion-reduce:transition-none md:flex',
        'data-[state=collapsed]:w-(--sidebar-width-icon)',
        className,
      )}
      {...props}
    >
      {children}
    </aside>
  );
}

/**
 * With the menu hidden only the icons are left: each one shows its name at
 * its right when the mouse rests on it or the keyboard reaches it. With the
 * menu visible the name is already written and there is no tooltip.
 */
export function SidebarTooltip({ label, children }: { label: string; children: React.ReactElement }) {
  const { open } = useSidebar();
  if (open) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right" align="center">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

/** The panel button: hides the menu or shows it again. Its name says which. */
export function SidebarTrigger({ className, ...props }: React.ComponentProps<'button'>) {
  const { open, toggleSidebar } = useSidebar();
  const label = open ? 'Ocultar menú' : 'Mostrar menú';
  return (
    <SidebarTooltip label={label}>
      <button
        type="button"
        data-slot="sidebar-trigger"
        aria-label={label}
        aria-expanded={open}
        onClick={toggleSidebar}
        className={cn(
          'flex size-10 flex-none items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40',
          className,
        )}
        {...props}
      >
        <PanelLeft aria-hidden="true" className="size-5" />
      </button>
    </SidebarTooltip>
  );
}
