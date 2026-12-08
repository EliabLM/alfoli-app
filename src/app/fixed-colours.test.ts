import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Every colour of a screen comes from a token of globals.css (ALF-37): a fixed
 * one does not change with the theme and reads badly in one of the two.
 */
const SRC = join(process.cwd(), 'src');

/** The brand does not change with the theme (Design: «La A no cambia»), and these files cannot read a CSS variable or must not. */
const BRAND_FILES = ['lib/brand.ts', 'app/icon.svg', 'app/manifest.ts', 'components/brand-mark.tsx'];

const PALETTE = 'white|black|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';

const FIXED: [string, RegExp][] = [
  ['a hex colour', /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/],
  ['an rgb, hsl or oklch colour', /(?<![A-Za-z])(?:rgba?|hsla?|oklch)\(/],
  ['a colour of the Tailwind palette', new RegExp(`\\b(?:bg|text|border|ring|fill|stroke|from|to|via|outline|shadow|divide)-(?:${PALETTE})\\b`)],
  ["Tailwind's black shadow", /\bshadow-(?:sm|md|lg|xl|2xl)\b(?!.*\bshadow-primary\b)/],
  // The foreground is light in the dark theme: as a veil it would light up the page.
  ['a veil of the text colour', /\bbg-foreground\/\d/],
];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
    if (!/\.(tsx?|css|svg)$/.test(entry.name) || /\.test\.tsx?$/.test(entry.name)) return [];
    return [relative(SRC, path).split(sep).join('/')];
  });
}

describe('colours', () => {
  it.each(FIXED)('no screen uses %s', (_kind, pattern) => {
    const found = sources(SRC)
      .filter((file) => file !== 'app/globals.css' && !BRAND_FILES.includes(file))
      .flatMap((file) =>
        readFileSync(join(SRC, file), 'utf8')
          .split('\n')
          .flatMap((line, index) => (pattern.test(line) ? [`${file}:${index + 1}`] : [])),
      );
    expect(found).toEqual([]);
  });
});

/** «Marco · paleta clara y oscura»: which token each surface takes, so it is told apart in dark too. */
describe('tokens of each surface', () => {
  const lines = (pattern: RegExp) =>
    sources(SRC).flatMap((file) =>
      readFileSync(join(SRC, file), 'utf8')
        .split('\n')
        .flatMap((line, index) => (pattern.test(line) ? [`${file}:${index + 1}`] : [])),
    );

  it('dividers and card edges use --border, not --secondary, which is lost on a dark card', () => {
    expect(lines(/\bborder-secondary\b/)).toEqual([]);
  });

  it('text on --accent uses --accent-foreground', () => {
    expect(lines(/\bbg-accent\b[^'"]*\btext-primary\b(?!-)/)).toEqual([]);
  });
});
