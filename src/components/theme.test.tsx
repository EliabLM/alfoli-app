import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider, ThemeSwitcher } from './theme';

/** jsdom has no matchMedia: the device's mode is the one each test sets. */
function deviceIn(mode: 'light' | 'dark') {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === '(prefers-color-scheme: dark)' && mode === 'dark',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

function renderSwitcher() {
  return render(
    <ThemeProvider>
      <ThemeSwitcher />
    </ThemeProvider>,
  );
}

const html = () => document.documentElement;

beforeEach(() => {
  localStorage.clear();
  html().className = '';
  html().removeAttribute('style');
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ThemeSwitcher', () => {
  it('offers three themes, Claro, Oscuro and Sistema, in that order', () => {
    deviceIn('light');
    renderSwitcher();
    const group = screen.getByRole('radiogroup', { name: 'Tema' });
    const named = ['Claro', 'Oscuro', 'Sistema'].map((name) => screen.getByRole('radio', { name }));
    expect(within(group).getAllByRole('radio')).toEqual(named);
  });

  it('starts on Sistema when this device has no choice saved, and follows its mode', () => {
    deviceIn('dark');
    renderSwitcher();
    expect((screen.getByRole('radio', { name: 'Sistema' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('radio', { name: 'Claro' }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByRole('radio', { name: 'Oscuro' }) as HTMLInputElement).checked).toBe(false);
    expect(html().classList.contains('dark')).toBe(true);
  });

  it('choosing Oscuro darkens the page and saves the choice on this device', () => {
    deviceIn('light');
    renderSwitcher();
    expect(html().classList.contains('dark')).toBe(false);

    act(() => {
      fireEvent.click(screen.getByRole('radio', { name: 'Oscuro' }));
    });

    expect((screen.getByRole('radio', { name: 'Oscuro' }) as HTMLInputElement).checked).toBe(true);
    expect(html().classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('theme')).toBe('dark');
  });

  it('choosing Claro wins over a dark device', () => {
    deviceIn('dark');
    renderSwitcher();

    act(() => {
      fireEvent.click(screen.getByRole('radio', { name: 'Claro' }));
    });

    expect(html().classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('theme')).toBe('light');
  });

  it('shows the choice saved on this device', () => {
    deviceIn('light');
    localStorage.setItem('theme', 'dark');
    renderSwitcher();
    expect((screen.getByRole('radio', { name: 'Oscuro' }) as HTMLInputElement).checked).toBe(true);
  });

  it('marks the chosen option with a 1 px ring: a shadow is barely seen on the dark theme', () => {
    deviceIn('dark');
    renderSwitcher();
    const option = (name: string) => screen.getByRole('radio', { name }).closest('label')!;
    expect(option('Sistema').className).toContain('shadow-[0_0_0_1px_var(--input)]');
    expect(option('Claro').className).not.toContain('shadow-');
    expect(option('Oscuro').className).not.toContain('shadow-');
  });
});
