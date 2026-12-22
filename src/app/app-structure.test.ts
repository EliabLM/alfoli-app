import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const OUTSIDE_THE_GATE = ['login/page.tsx', 'sin-conexion/page.tsx', 'privacidad/page.tsx', 'invitacion/[token]/page.tsx', 'registro/page.tsx', 'olvide-mi-clave/page.tsx', 'clave-nueva/[token]/page.tsx'];

function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pages(path);
    return entry.name === 'page.tsx' ? [relative(__APP_DIR, path).split(sep).join('/')] : [];
  });
}

const __APP_DIR = join(process.cwd(), 'src', 'app');

describe('app routes', () => {
  it('every page is inside (app)/ unless it is listed as outside the gate or is a public one', () => {
    const stray = pages(__APP_DIR).filter(
      (page) => !page.startsWith('(app)/') && !page.startsWith('(public)/') && !OUTSIDE_THE_GATE.includes(page),
    );
    expect(stray).toEqual([]);
  });

  it('the public pages never ask for a session, a menu or the privacy notice', async () => {
    const { readFile } = await import('node:fs/promises');
    const files = [...pages(join(__APP_DIR, '(public)')).map((page) => join(__APP_DIR, page)), join(__APP_DIR, '(public)', 'layout.tsx')];
    expect(files.length).toBeGreaterThan(3);
    for (const file of files) {
      const source = await readFile(file, 'utf8');
      expect(source, file).not.toMatch(/requireAppAccess|getCurrentUser|getCurrentChurch|appAccess|from '@\/server\/current'/);
      expect(source, file).not.toMatch(/app-sidebar|BottomBar|AppSidebar/);
    }
  });

  it('every public page reads the database on each request and says whether it may be indexed', async () => {
    const { readFile } = await import('node:fs/promises');
    for (const page of pages(join(__APP_DIR, '(public)'))) {
      const source = await readFile(join(__APP_DIR, page), 'utf8');
      expect(source, page).toContain("export const dynamic = 'force-dynamic'");
      expect(source, page).toContain('requirePublicFlagOn');
    }
  });

  it('the (app) layout calls requireAppAccess', async () => {
    const { readFile } = await import('node:fs/promises');
    const layout = await readFile(join(__APP_DIR, '(app)', 'layout.tsx'), 'utf8');
    expect(layout).toContain('requireAppAccess()');
  });
});
