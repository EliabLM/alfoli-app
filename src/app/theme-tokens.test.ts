import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The dark theme only changes the values of the approved tokens (Design,
 * «Marco · paleta clara y oscura», spec #78): every light token has its dark
 * pair, so no screen is left with a light colour on a dark page.
 */
const css = readFileSync(join(process.cwd(), 'src', 'app', 'globals.css'), 'utf8');

function block(selector: string): string {
  return css.match(new RegExp(`(?:^|\\n)${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
}

function tokens(selector: string): Record<string, string> {
  return Object.fromEntries([...block(selector).matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim().toLowerCase()]));
}

const light = tokens(':root');
const dark = tokens('.dark');

const DARK_FROM_DESIGN = {
  '--background': '#141311',
  '--foreground': '#eceae4',
  '--card': '#1d1b18',
  '--popover': '#23211e',
  '--primary': '#7bcba5',
  '--primary-foreground': '#0f2a1f',
  '--secondary': '#2a2823',
  '--secondary-foreground': '#eceae4',
  '--muted': '#26241f',
  '--muted-foreground': '#a8a296',
  '--accent': '#1e3a2f',
  '--accent-foreground': '#9ad8b9',
  '--income': '#6ccb9c',
  '--destructive': '#f2877c',
  '--destructive-foreground': '#2a0b07',
  '--destructive-soft': '#3a1c19',
  '--warning': '#f0b95a',
  '--warning-soft': '#36290f',
  '--info': '#8db4f5',
  '--info-soft': '#1a2740',
  '--border': '#34312b',
  '--input': '#7a7468',
  '--ring': '#5fb891',
  '--new-row': '#1a2a22',
};

describe('dark theme tokens', () => {
  it('the .dark block has the values of the Design', () => {
    expect(dark).toMatchObject(DARK_FROM_DESIGN);
  });

  it('every colour token of the light theme has its dark pair', () => {
    const colours = Object.keys(light).filter((name) => name !== '--radius');
    expect(colours.filter((name) => !(name in dark))).toEqual([]);
  });

  it('the new row token exists in both themes and Tailwind knows it', () => {
    expect(light['--new-row']).toBe('#f3f9f5');
    expect(css).toContain('--color-new-row: var(--new-row);');
  });

  it('the browser draws native controls, scrollbars and autofill with the chosen theme', () => {
    expect(block(':root')).toMatch(/\bcolor-scheme:\s*light;/);
    expect(block('.dark')).toMatch(/\bcolor-scheme:\s*dark;/);
  });

  it('the veil behind dialogs and the shadow of what floats are tokens, with the values of the Design', () => {
    expect(light['--overlay']).toBe('rgba(28, 26, 23, 0.35)');
    expect(dark['--overlay']).toBe('rgba(0, 0, 0, 0.6)');
    expect(light['--shadow']).toBe('0 8px 24px rgba(28, 26, 23, 0.16)');
    expect(dark['--shadow']).toBe('0 8px 24px rgba(0, 0, 0, 0.5)');
    expect(css).toContain('--color-overlay: var(--overlay);');
  });

  it('the dark: variant follows the class that next-themes sets', () => {
    expect(css).toContain('@custom-variant dark (&:where(.dark, .dark *));');
  });
});

/** WCAG 2 contrast of two opaque hex colours. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((at) => {
      const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The text and background of each figure of the book, each badge of a difference and the help of a field. */
const FIGURES: [string, string, string][] = [
  ['income', '--income', '--card'],
  ['income on a new row', '--income', '--new-row'],
  ['expense and balance', '--foreground', '--card'],
  ['expense on a new row', '--foreground', '--new-row'],
  ['detail on a new row', '--muted-foreground', '--new-row'],
  ['negative fund', '--destructive', '--destructive-soft'],
  ['Falta', '--destructive', '--destructive-soft'],
  ['Sobra and Pendiente', '--warning', '--warning-soft'],
  ['Cuadra and Conciliado', '--accent-foreground', '--accent'],
  ['Sin anotar', '--muted-foreground', '--muted'],
  ['help inside a field, as in the member search', '--muted-foreground', '--card'],
];

describe.each([
  ['light', light],
  ['dark', { ...light, ...dark }],
])('AA contrast of the figures, differences and help (%s)', (_theme, palette) => {
  it.each(FIGURES)('%s', (_name, text, background) => {
    expect(contrast(palette[text], palette[background])).toBeGreaterThanOrEqual(4.5);
  });
});
