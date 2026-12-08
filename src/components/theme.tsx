'use client';

import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { ThemeProvider as NextThemesProvider, useTheme } from 'next-themes';
import { useId, useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';

/**
 * Light, dark or the device's mode (spec #78). next-themes puts the `dark`
 * class on <html> with an inline script that runs before the first paint, so
 * no page flashes the wrong theme, and keeps the choice in this device's
 * localStorage: it is not saved in the account and outlives signing out.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {children}
    </NextThemesProvider>
  );
}

type ThemeValue = 'light' | 'dark' | 'system';

const THEMES: { value: ThemeValue; label: string; icon: LucideIcon }[] = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Oscuro', icon: Moon },
  { value: 'system', label: 'Sistema', icon: Monitor },
];

const subscribe = () => () => {};

/** False in the server's HTML and while it hydrates: the saved choice is only known in the browser. */
function useHydrated() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

/**
 * The three themes as one radio group, Sistema by default. `compact` is the
 * size of the side menu's foot; the full size is the one of Más on a phone.
 * The group is named «Tema», or by the heading `labelledBy` points to.
 */
export function ThemeSwitcher({ compact = false, labelledBy }: { compact?: boolean; labelledBy?: string }) {
  const { theme, setTheme } = useTheme();
  const hydrated = useHydrated();
  const name = useId();
  const chosen = hydrated ? (theme ?? 'system') : null;

  return (
    <div
      role="radiogroup"
      aria-label={labelledBy ? undefined : 'Tema'}
      aria-labelledby={labelledBy}
      className={cn('grid grid-cols-3 bg-muted', compact ? 'gap-0.5 rounded-[10px] p-[3px]' : 'gap-1 rounded-xl p-1')}
    >
      {THEMES.map(({ value, label, icon: Icon }) => {
        const active = chosen === value;
        return (
          <label
            key={value}
            className={cn(
              'relative flex cursor-pointer items-center justify-center outline-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/40',
              compact ? 'h-9 gap-1 rounded-lg text-xs' : 'h-11 gap-2 rounded-[9px] text-[15px]',
              active ? 'bg-card font-semibold text-foreground shadow-[0_1px_2px_rgba(28,26,23,.14)]' : 'font-medium text-muted-foreground',
            )}
          >
            <input
              type="radio"
              name={name}
              value={value}
              checked={active}
              onChange={() => setTheme(value)}
              className="sr-only"
            />
            <Icon aria-hidden="true" className={compact ? 'size-3.5' : 'size-[18px]'} />
            {label}
          </label>
        );
      })}
    </div>
  );
}

/**
 * The theme as one icon that moves on to the next one with each click,
 * Claro → Oscuro → Sistema → Claro: the selector of the hidden side menu.
 * Before hydrating the saved choice is unknown, and it shows Sistema.
 */
export function useThemeCycle(): { current: string; next: string; icon: LucideIcon; cycle: () => void } {
  const { theme, setTheme } = useTheme();
  const hydrated = useHydrated();
  const index = Math.max(
    0,
    THEMES.findIndex(({ value }) => value === (hydrated ? (theme ?? 'system') : 'system')),
  );
  const current = THEMES[index];
  const next = THEMES[(index + 1) % THEMES.length];
  return { current: current.label, next: next.label, icon: current.icon, cycle: () => setTheme(next.value) };
}
