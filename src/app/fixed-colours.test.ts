import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(process.cwd(), 'src');

const BRAND_FILES = ['lib/brand.ts', 'app/icon.svg', 'app/manifest.ts', 'components/brand-mark.tsx', 'server/mail-template.ts'];

const PALETTE = 'white|black|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';

const FIXED: [string, RegExp][] = [
  ['a hex colour', /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/],
  ['an rgb, hsl or oklch colour', /(?<![A-Za-z])(?:rgba?|hsla?|oklch)\(/],
  ['a colour of the Tailwind palette', new RegExp(`\\b(?:bg|text|border|ring|fill|stroke|from|to|via|outline|shadow|divide)-(?:${PALETTE})\\b`)],
  ["Tailwind's black shadow", /\bshadow-(?:sm|md|lg|xl|2xl)\b(?!.*\bshadow-primary\b)/],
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

describe('tokens of each surface', () => {
  const lines = (pattern: RegExp) =>
    sources(SRC).flatMap((file) =>
      readFileSync(join(SRC, file), 'utf8')
        .split('\n')
        .flatMap((line, index) => (pattern.test(line) ? [`${file}:${index + 1}`] : [])),
    );

  it('dividers and card edges use --border, not --secondary, which is lost on a dark card', () => {
    expect(lines(/\b(?:border|divide)-secondary\b/)).toEqual([]);
  });

  it('text on --accent uses --accent-foreground', () => {
    expect(lines(/\bbg-accent\b[^'"]*\btext-primary\b(?!-)/)).toEqual([]);
  });
});
