import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkClientReferences } from './client-references';

let project: string;

beforeEach(() => {
  project = mkdtempSync(join(tmpdir(), 'client-references-'));
});

afterEach(() => rmSync(project, { recursive: true, force: true }));

const write = (path: string, content: string) => {
  mkdirSync(dirname(join(project, '.next/server', path)), { recursive: true });
  writeFileSync(join(project, '.next/server', path), content);
};

const reference = (file: string, name: string) =>
  `(0,d.registerClientReference)(function(){throw Error("Attempted to call ${name}() from the server but ${name} is on the client. It's not possible to invoke a client function from the server, it can only be rendered as a Component or passed to props of a Client Component.")},${JSON.stringify(join(project, file))},${JSON.stringify(name)})`;

const defaultReference = (file: string) =>
  `(0,c(76700).registerClientReference)(function(){throw Error(${JSON.stringify(`Attempted to call the default export of "${join(project, file)}" from the server, but it's on the client.`)})},${JSON.stringify(join(project, file))},"default")`;

function page(route: string, code: string, { chunks = [] as number[], manifest = [] as string[] } = {}) {
  write(`app${route}.js`, `(()=>{var a={};a.modules={1:()=>{${code}}};var c=b.X(0,[${chunks.join(',')}],()=>b(b.s=1))})();`);
  const clientModules = Object.fromEntries(manifest.map((key) => [join(project, key), { id: 1, name: '*', chunks: [] }]));
  write(
    `app${route}_client-reference-manifest.js`,
    `globalThis.__RSC_MANIFEST=(globalThis.__RSC_MANIFEST||{});globalThis.__RSC_MANIFEST[${JSON.stringify(route)}]=${JSON.stringify({ clientModules })}`,
  );
  return [route, `app${route}.js`] as const;
}

const paths = (...pages: (readonly [string, string])[]) => write('app-paths-manifest.json', JSON.stringify(Object.fromEntries(pages)));

const badge = 'src/app/badge.tsx';
const button = 'src/app/button.tsx';

describe('checkClientReferences', () => {
  it('names the page, the file and the piece that are missing from the manifest', () => {
    paths(page('/(app)/acta/[id]/page', `${reference(button, 'PrintButton')};${reference(badge, 'DifferenceBadge')}`, { manifest: [button] }));
    expect(checkClientReferences(project)).toEqual([`página /(app)/acta/[id]/page · archivo ${badge} · pieza DifferenceBadge`]);
  });

  it('accepts a file listed in the manifest', () => {
    paths(page('/a/page', reference(badge, 'DifferenceBadge'), { manifest: [badge] }));
    expect(checkClientReferences(project)).toEqual([]);
  });

  it('accepts a piece listed with its name', () => {
    paths(page('/a/page', reference(badge, 'DifferenceBadge'), { manifest: [`${badge}#DifferenceBadge`] }));
    expect(checkClientReferences(project)).toEqual([]);
  });

  it('looks into the server chunks the page loads', () => {
    write('chunks/77.js', `exports.modules={2:()=>{${reference(badge, 'DifferenceBadge')}}}`);
    paths(page('/a/page', reference(button, 'PrintButton'), { chunks: [77], manifest: [button] }));
    expect(checkClientReferences(project)).toEqual([`página /a/page · archivo ${badge} · pieza DifferenceBadge`]);
  });

  it('checks each page against its own manifest', () => {
    paths(
      page('/a/page', reference(badge, 'DifferenceBadge'), { manifest: [badge] }),
      page('/b/page', reference(badge, 'DifferenceBadge')),
    );
    expect(checkClientReferences(project)).toEqual([`página /b/page · archivo ${badge} · pieza DifferenceBadge`]);
  });

  it('reads default exports, whose message quotes the path', () => {
    paths(page('/a/page', defaultReference(badge)));
    expect(checkClientReferences(project)).toEqual([`página /a/page · archivo ${badge} · pieza default`]);
  });

  it('checks whole modules proxied without export names', () => {
    paths(page('/a/page', `${reference(button, 'PrintButton')};(0,d.createClientModuleProxy)(${JSON.stringify(join(project, badge))})`, { manifest: [button] }));
    expect(checkClientReferences(project)).toEqual([`página /a/page · archivo ${badge} · pieza *`]);
  });

  it('ignores route handlers', () => {
    paths(page('/a/page', reference(badge, 'X'), { manifest: [badge] }), ['/api/health/route', 'app/api/health/route.js']);
    expect(checkClientReferences(project)).toEqual([]);
  });

  it('fails when a page has no manifest', () => {
    paths(page('/a/page', reference(badge, 'X')));
    rmSync(join(project, '.next/server/app/a/page_client-reference-manifest.js'));
    expect(checkClientReferences(project)).toEqual(['página /a/page · falta su page_client-reference-manifest.js']);
  });

  it('fails when a reference is written in a form it cannot read', () => {
    paths(page('/a/page', `${reference(badge, 'X')};(0,d.registerClientReference)(e,f,g)`, { manifest: [badge] }));
    expect(checkClientReferences(project)).toEqual(['página /a/page · hay 1 referencia de cliente que la comprobación no sabe leer']);
  });

  it('fails when no page has references, instead of passing without looking', () => {
    paths(page('/a/page', 'void 0'));
    expect(checkClientReferences(project)).toEqual(['no se encontró ninguna referencia de cliente: revisa la comprobación contra esta versión de Next']);
  });
});

describe('pnpm build', () => {
  it('runs the check after next build', () => {
    const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: { build: string } };
    expect(scripts.build).toBe('next build && tsx scripts/build/check-client-references.ts');
  });
});
