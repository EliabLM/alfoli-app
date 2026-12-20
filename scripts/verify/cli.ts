import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { runCompare } from './compare';
import { realDeps, resolveCommit, runScript } from './compare-deps';
import { parseFlagList, VERIFY_PORT } from './guard';
import { formatTable, runReadOnlyQuery } from './query';
import { databaseUrls, startServer, stopServer, VerifyError } from './server';
import { TEST_CHURCH } from '../../e2e/fixtures';
import { findChurchOfUser } from '@/server/churches';
import { createDb } from '@/server/db';

const USAGE = [
  'Uso:',
  '  pnpm verify up [--flags a,b,c --por <quién>] [--puerto <n>]',
  '  pnpm verify down',
  '  pnpm verify capture <guion> [--salida <carpeta>]',
  '  pnpm verify compare <commit-base> <guion> [--salida <carpeta>] [--flags a,b,c --por <quién>] [--puerto <n>]',
  '  pnpm verify query "<SELECT ...>" [--salida <archivo>] [--iglesia <id>]',
  `Levanta Alfolí de este worktree en el puerto ${VERIFY_PORT} con la iglesia de prueba, o lo apaga por su PID.`,
  'Usa DATABASE_URL y DATABASE_URL_APP del entorno o del .env del worktree; solo una base de esta máquina.',
  'Con --flags enciende esas funciones en la iglesia de prueba; --por deja quién lo hizo en la bitácora.',
  'capture corre el guion contra el servidor ya levantado y deja las capturas en la carpeta (por defecto .verify/evidencia).',
  'compare saca las capturas en el commit base (antes/), lo apaga y borra su worktree, y luego en este worktree (despues/).',
  'query corre una consulta de solo lectura con el rol de la app y la imprime como texto; con --salida la guarda.',
].join('\n');

const root = fileURLToPath(new URL('../..', import.meta.url));
const log = (line: string) => console.log(line);

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    options: {
      flags: { type: 'string' },
      por: { type: 'string' },
      puerto: { type: 'string' },
      salida: { type: 'string' },
      iglesia: { type: 'string' },
    },
    allowPositionals: true,
  });
  const [command, ...rest] = positionals;
  const arity = { up: 0, down: 0, capture: 1, compare: 2, query: 1 }[command as string];
  if (arity === undefined || rest.length !== arity) {
    console.error(USAGE);
    return 2;
  }
  if (command === 'query') return query(rest[0], values.salida, values.iglesia);
  if (command === 'down') {
    const { survivors } = await stopServer(root, log);
    return survivors.length === 0 ? 0 : 1;
  }
  const flags = parseFlagList(values.flags);
  if (flags.length > 0 && !values.por) {
    console.error('Falta --por <quién enciende los flags>.');
    return 2;
  }
  const port = values.puerto ? Number(values.puerto) : VERIFY_PORT;
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    console.error('--puerto debe ser un número entre 1024 y 65535.');
    return 2;
  }
  if (command === 'capture') {
    const outDir = resolve(values.salida ?? `${root}/.verify/evidencia`);
    await runScript(root, resolve(rest[0]), outDir, port);
    return 0;
  }
  if (command === 'compare') {
    const [base, script] = rest;
    const outDir = resolve(values.salida ?? `${root}/.verify/evidencia`);
    const deps = realDeps({ root, port, flags, operator: values.por, log });
    const urls = databaseUrls(root);
    process.env.DATABASE_URL ??= urls.owner;
    process.env.DATABASE_URL_APP ??= urls.app;
    await runCompare({ root, base: resolveCommit(root, base), script: resolve(script), outDir }, deps);
    log(`Capturas en ${outDir}/antes y ${outDir}/despues.`);
    return 0;
  }
  await startServer({ root, port, flags, operator: values.por, log });
  return 0;
}

async function testChurchId(appUrl: string): Promise<string | undefined> {
  const db = createDb(appUrl);
  try {
    const user = await db.user.findUnique({ where: { email: TEST_CHURCH.treasurer.email }, select: { id: true } });
    return user ? (await findChurchOfUser(db, user.id))?.id : undefined;
  } finally {
    await db.$disconnect();
  }
}

async function query(sql: string, output: string | undefined, churchId: string | undefined): Promise<number> {
  const { app } = databaseUrls(root);
  const church = churchId ?? (await testChurchId(app));
  const text = formatTable(await runReadOnlyQuery(app, sql, { churchId: church }));
  if (output) {
    mkdirSync(dirname(resolve(output)), { recursive: true });
    writeFileSync(resolve(output), `${sql.trim()}\n\n${text}\n`);
  }
  log(text);
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(error instanceof VerifyError ? error.exitCode : 1);
  },
);
