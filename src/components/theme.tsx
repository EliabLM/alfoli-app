'use client';

import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { ThemeProvider as NextThemesProvider, useTheme } from 'next-themes';
import { useId, useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';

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

function useHydrated() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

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
              active ? 'bg-card font-semibold text-foreground shadow-[0_0_0_1px_var(--input)]' : 'font-medium text-muted-foreground',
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
