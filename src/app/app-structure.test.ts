import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const OUTSIDE_THE_GATE = ['login/page.tsx', 'privacidad/page.tsx', 'invitacion/[token]/page.tsx'];

function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pages(path);
    return entry.name === 'page.tsx' ? [relative(__APP_DIR, path).split(sep).join('/')] : [];
  });
}

const __APP_DIR = join(process.cwd(), 'src', 'app');

describe('app routes', () => {
  it('every page is inside (app)/ unless it is listed as outside the gate', () => {
    const stray = pages(__APP_DIR).filter((page) => !page.startsWith('(app)/') && !OUTSIDE_THE_GATE.includes(page));
    expect(stray).toEqual([]);
  });

  it('the (app) layout calls requireAppAccess', async () => {
    const { readFile } = await import('node:fs/promises');
    const layout = await readFile(join(__APP_DIR, '(app)', 'layout.tsx'), 'utf8');
    expect(layout).toContain('requireAppAccess()');
  });
});
