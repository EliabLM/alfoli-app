import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { TEST_CHURCH } from '../../e2e/fixtures';
import { assertSafeDatabase, VERIFY_PORT } from './guard';
import { groupMembers, startTimeOf, stopGroup } from './process-group';
import { describeHolder, findPortHolder } from './port-holder';
import { enableChurchFlags, seedTestChurch } from './seed';

export class VerifyError extends Error {
  constructor(
    message: string,
    readonly exitCode = 1,
  ) {
    super(message);
    this.name = 'VerifyError';
  }
}

export type ServerMode = 'start' | 'dev';

type State = { pid: number; startTime: string; port: number; mode: ServerMode; startedAt: string };

export type UpOptions = { root: string; port?: number; flags: string[]; operator?: string; log: (line: string) => void };

const NICE = '15';
const START_TIMEOUT_MS = 90_000;
const DEV_TIMEOUT_MS = 240_000;

const stateFile = (root: string) => join(root, '.verify', 'server.json');
const logFile = (root: string) => join(root, '.verify', 'server.log');
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function chooseMode(root: string): ServerMode {
  return existsSync(join(root, '.next', 'BUILD_ID')) ? 'start' : 'dev';
}

function readState(root: string): State | null {
  try {
    return JSON.parse(readFileSync(stateFile(root), 'utf8')) as State;
  } catch {
    return null;
  }
}

function isOurs(state: State): boolean {
  return startTimeOf(state.pid) === state.startTime && groupMembers(state.pid).length > 0;
}

export function databaseUrls(root: string): { owner: string; app: string } {
  const fromFile = existsSync(join(root, '.env')) ? parseEnv(readFileSync(join(root, '.env'), 'utf8')) : {};
  const owner = process.env.DATABASE_URL ?? fromFile.DATABASE_URL ?? '';
  const app = process.env.DATABASE_URL_APP ?? fromFile.DATABASE_URL_APP ?? '';
  assertSafeDatabase(owner);
  assertSafeDatabase(app);
  return { owner, app };
}

function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
  });
}

function migrate(root: string, ownerUrl: string): void {
  const result = spawnSync('nice', ['-n', NICE, join(root, 'node_modules', '.bin', 'prisma'), 'migrate', 'deploy'], {
    cwd: root,
    env: { ...process.env, DATABASE_URL: ownerUrl },
    encoding: 'utf8',
  });
  if (result.status !== 0) throw new VerifyError(`No se pudieron aplicar las migraciones:\n${result.stdout}${result.stderr}`);
}

function serverEnv(root: string, appUrl: string, port: number): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    DATABASE_URL: undefined,
    DATABASE_URL_APP: appUrl,
    BETTER_AUTH_SECRET: 'verify-only-secret-not-for-any-deployment',
    BETTER_AUTH_URL: `http://127.0.0.1:${port}`,
    TZ: 'America/Bogota',
    NEXT_TELEMETRY_DISABLED: '1',
    AUTH_SIGN_IN_MAX_ATTEMPTS: '1000',
    SIGNUP_MAX_ATTEMPTS: '1000',
    ALFOLI_LEGAL_ADDRESS: 'Carrera 9 # 8-7',
    ALFOLI_LEGAL_CITY: 'Villa Ejemplo',
    ALFOLI_LEGAL_PHONE: '601 000 0000',
    ALFOLI_LEGAL_EMAIL: 'alfoli@ejemplo.test',
    ALFOLI_MAIL_LOG: join(root, '.verify', 'mail.log'),
  };
  Reflect.deleteProperty(env, 'NODE_ENV');
  return env;
}

function tail(path: string, lines: number): string {
  try {
    return readFileSync(path, 'utf8').trimEnd().split('\n').slice(-lines).join('\n');
  } catch {
    return '';
  }
}

async function waitUntilReady(root: string, state: State): Promise<void> {
  const deadline = Date.now() + (state.mode === 'dev' ? DEV_TIMEOUT_MS : START_TIMEOUT_MS);
  while (Date.now() < deadline) {
    if (groupMembers(state.pid).length === 0) {
      throw new VerifyError(`El servidor se cerró al arrancar. Fin de ${logFile(root)}:\n${tail(logFile(root), 20)}`);
    }
    const status = await fetch(`http://127.0.0.1:${state.port}/api/health`, { signal: AbortSignal.timeout(5000) }).then(
      (response) => response.status,
      () => null,
    );
    if (status === 200) return;
    await sleep(500);
  }
  await stopGroup(state.pid);
  rmSync(stateFile(root), { force: true });
  throw new VerifyError(`El servidor no respondió a tiempo en el puerto ${state.port}. Fin de ${logFile(root)}:\n${tail(logFile(root), 20)}`);
}

function report(state: State, flags: string[], log: (line: string) => void): void {
  const { treasurer, pastor } = TEST_CHURCH;
  log(`Alfolí listo en http://127.0.0.1:${state.port} (PID ${state.pid}, modo next ${state.mode}).`);
  log(`Tesorero: ${treasurer.email} / ${treasurer.password}`);
  log(`Pastor: ${pastor.email} / ${pastor.password}`);
  if (flags.length > 0) log(`Flags encendidos en la iglesia de prueba: ${flags.join(', ')}`);
  log('Para apagarlo: pnpm verify down');
}

export async function startServer(options: UpOptions): Promise<State> {
  const { root, flags, log } = options;
  const port = options.port ?? VERIFY_PORT;
  const urls = databaseUrls(root);

  const running = readState(root);
  if (running && !isOurs(running)) rmSync(stateFile(root), { force: true });
  const alive = running && isOurs(running) ? running : null;
  if (alive && alive.port !== port) {
    throw new VerifyError(`Ya hay un servidor de este worktree en el puerto ${alive.port} (PID ${alive.pid}). Apágalo antes con «pnpm verify down».`);
  }
  if (!alive && !(await isPortFree(port))) {
    const holder = findPortHolder(port);
    throw new VerifyError(
      holder ? describeHolder(port, holder) : `El puerto ${port} ya está ocupado por un proceso que no se pudo identificar. No lo apagué.`,
      3,
    );
  }

  migrate(root, urls.owner);
  const { churchId } = await seedTestChurch(urls.app, { withPastor: true });
  if (flags.length > 0) await enableChurchFlags(urls.owner, churchId, flags, options.operator ?? '');

  if (alive) {
    log('Este worktree ya tenía su servidor levantado.');
    report(alive, flags, log);
    return alive;
  }

  const bin = join(root, 'node_modules', '.bin', 'next');
  if (!existsSync(bin)) throw new VerifyError('No encuentro node_modules/.bin/next: corre «pnpm install» primero.');
  const mode = chooseMode(root);
  mkdirSync(join(root, '.verify'), { recursive: true });
  const logFd = openSync(logFile(root), 'a');
  const child = spawn('nice', ['-n', NICE, bin, mode, '-H', '127.0.0.1', '-p', String(port)], {
    cwd: root,
    env: serverEnv(root, urls.app, port),
    detached: true,
    stdio: ['ignore', logFd, logFd],
  });
  closeSync(logFd);
  await new Promise<void>((resolve, reject) => {
    child.once('error', reject);
    child.once('spawn', () => resolve());
  });
  child.unref();

  const state: State = { pid: child.pid!, startTime: startTimeOf(child.pid!) ?? '', port, mode, startedAt: new Date().toISOString() };
  writeFileSync(stateFile(root), JSON.stringify(state));
  await waitUntilReady(root, state);
  report(state, flags, log);
  return state;
}

export async function stopServer(root: string, log: (line: string) => void): Promise<{ survivors: number[] }> {
  const state = readState(root);
  if (!state) {
    log('No hay un servidor de verificación levantado en este worktree.');
    return { survivors: [] };
  }
  if (!isOurs(state)) {
    rmSync(stateFile(root), { force: true });
    log(`El servidor (PID ${state.pid}) ya estaba apagado.`);
    return { survivors: [] };
  }
  const { survivors } = await stopGroup(state.pid);
  if (survivors.length === 0) rmSync(stateFile(root), { force: true });
  log(survivors.length === 0 ? `Servidor apagado (PID ${state.pid} y sus hijos). No queda ningún proceso vivo.` : `Quedaron procesos vivos: ${survivors.join(', ')}.`);
  return { survivors };
}
