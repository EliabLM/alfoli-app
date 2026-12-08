import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The dark theme only changes the values of the approved tokens (Design,
 * «Marco · paleta clara y oscura», spec #78): every light token has its dark
 * pair, so no screen is left with a light colour on a dark page.
 */
const css = readFileSync(join(process.cwd(), 'src', 'app', 'globals.css'), 'utf8');

function tokens(selector: string): Record<string, string> {
  const block = css.match(new RegExp(`(?:^|\\n)${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
  return Object.fromEntries([...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim().toLowerCase()]));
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

  it('the dark: variant follows the class that next-themes sets', () => {
    expect(css).toContain('@custom-variant dark (&:where(.dark, .dark *));');
  });
});
