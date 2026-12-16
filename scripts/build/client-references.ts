import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { runInNewContext } from 'node:vm';

type Reference = { file: string; name: string };
type Manifests = { __RSC_MANIFEST?: Record<string, { clientModules: Record<string, unknown> }> };

const STRING = String.raw`"(?:[^"\\]|\\.)*"`;
const REGISTERED = new RegExp(
  String.raw`registerClientReference\)\(function\(\)\{throw Error\(${STRING}\)\},(${STRING}),(${STRING})\)`,
  'g',
);
const PROXIED = new RegExp(String.raw`createClientModuleProxy\)\((${STRING})\)`, 'g');
const REGISTER_CALL = /registerClientReference\)\(/g;
const PROXY_CALL = /createClientModuleProxy\)\(/g;

const read = (literal: string) => JSON.parse(literal) as string;

function referencesIn(code: string): { references: Reference[]; unread: number } {
  const references = [
    ...Array.from(code.matchAll(REGISTERED), (match) => ({ file: read(match[1]), name: read(match[2]) })),
    ...Array.from(code.matchAll(PROXIED), (match) => ({ file: read(match[1]), name: '*' })),
  ];
  const calls = (code.match(REGISTER_CALL)?.length ?? 0) + (code.match(PROXY_CALL)?.length ?? 0);
  return { references, unread: calls - references.length };
}

function serverCode(serverDir: string, entry: string): string {
  const code = readFileSync(join(serverDir, entry), 'utf8');
  const chunks = Array.from(code.matchAll(/\.X\(0,\[([\d,]*)\]/g), (match) => match[1].split(',').filter(Boolean)).flat();
  return [code, ...chunks.map((id) => readFileSync(join(serverDir, 'chunks', `${id}.js`), 'utf8'))].join('\n');
}

function clientModulesOf(path: string, route: string): Record<string, unknown> | null {
  if (!existsSync(path)) return null;
  const sandbox: Manifests = {};
  runInNewContext(readFileSync(path, 'utf8'), sandbox);
  return sandbox.__RSC_MANIFEST?.[route]?.clientModules ?? null;
}

export function checkClientReferences(projectDir: string): string[] {
  const serverDir = join(projectDir, '.next', 'server');
  const entries = JSON.parse(readFileSync(join(serverDir, 'app-paths-manifest.json'), 'utf8')) as Record<string, string>;
  const problems: string[] = [];
  let seen = 0;

  for (const [route, entry] of Object.entries(entries)) {
    if (!route.endsWith('/page')) continue;
    const { references, unread } = referencesIn(serverCode(serverDir, entry));
    seen += references.length + unread;
    if (unread > 0) {
      problems.push(`página ${route} · hay ${unread} ${unread === 1 ? 'referencia' : 'referencias'} de cliente que la comprobación no sabe leer`);
    }
    const modules = clientModulesOf(join(serverDir, entry.replace(/\.js$/, '_client-reference-manifest.js')), route);
    if (!modules) {
      problems.push(`página ${route} · falta su page_client-reference-manifest.js`);
      continue;
    }
    const missing = new Set(
      references
        .filter(({ file, name }) => !Object.hasOwn(modules, file) && !Object.hasOwn(modules, `${file}#${name}`))
        .map(({ file, name }) => `página ${route} · archivo ${relative(projectDir, file)} · pieza ${name}`),
    );
    problems.push(...missing);
  }

  if (seen === 0) return ['no se encontró ninguna referencia de cliente: revisa la comprobación contra esta versión de Next'];
  return problems;
}
