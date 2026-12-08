import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** The build must not depend on Google answering: the fonts live in the repo (ALF-137). */

const src = fileURLToPath(new URL('..', import.meta.url));
const fonts = fileURLToPath(new URL('./fonts', import.meta.url));

const sources = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter(
  (file) => /\.(tsx?|css)$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.startsWith('generated'),
);

describe('fonts', () => {
  it('no source asks Google for a font', () => {
    const offenders = sources.filter((file) =>
      /next\/font\/google|fonts\.(googleapis|gstatic)\.com/.test(readFileSync(join(src, file), 'utf8')),
    );
    expect(offenders).toEqual([]);
  });

  it.each(['inter', 'source-serif-4'])('%s ships with its open license', (family) => {
    const folder = join(fonts, family);
    expect(existsSync(folder), `missing ${folder}`).toBe(true);
    expect(readdirSync(folder).filter((file) => file.endsWith('.woff2'))).not.toEqual([]);
    expect(readFileSync(join(folder, 'OFL.txt'), 'utf8')).toContain('SIL OPEN FONT LICENSE Version 1.1');
  });
});
