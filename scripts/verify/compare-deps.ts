import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CompareDeps } from './compare';
import { startServer, stopServer, VerifyError } from './server';

const NICE = '15';

export type RealDepsOptions = { root: string; port: number; flags: string[]; operator?: string; log: (line: string) => void };

function git(root: string, args: string[]): string {
  return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim();
}

export function resolveCommit(root: string, ref: string): string {
  try {
    return git(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
  } catch {
    throw new VerifyError(`No encuentro el commit base «${ref}» en este repositorio.`, 2);
  }
}

export function realDeps(options: RealDepsOptions): CompareDeps {
  const { root, port, flags, operator, log } = options;
  return {
    resetDirectory: (directory) => {
      rmSync(directory, { recursive: true, force: true });
      mkdirSync(directory, { recursive: true });
    },
    addWorktree: async (commit) => {
      const path = mkdtempSync(join(tmpdir(), 'alfoli-base-'));
      git(root, ['worktree', 'add', '--detach', '--force', path, commit]);
      symlinkSync(join(root, 'node_modules'), join(path, 'node_modules'));
      log('El commit base no trae build: se levanta con next dev, que compila cada ruta la primera vez.');
      execFileSync('nice', ['-n', NICE, join(root, 'node_modules', '.bin', 'prisma'), 'generate'], {
        cwd: path,
        env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL ?? 'postgresql://127.0.0.1/generate' },
        stdio: 'ignore',
      });
      return path;
    },
    removeWorktree: async (path) => {
      rmSync(join(path, 'node_modules'), { force: true });
      try {
        git(root, ['worktree', 'remove', '--force', path]);
      } finally {
        rmSync(path, { recursive: true, force: true });
        git(root, ['worktree', 'prune']);
      }
      log(`Worktree temporal borrado: ${path}`);
    },
    up: async (target) => {
      await startServer({ root: target, port, flags, operator, log });
    },
    down: async (target) => {
      const { survivors } = await stopServer(target, log);
      if (survivors.length > 0) throw new VerifyError(`No se pudo apagar el servidor de ${target}: quedan procesos vivos.`);
    },
    runScript: (script, outDir) => runScript(root, script, outDir, port),
    log,
  };
}

export function runScript(root: string, script: string, outDir: string, port: number): Promise<void> {
  if (!existsSync(script)) throw new VerifyError(`No existe el guion ${script}.`, 2);
  mkdirSync(outDir, { recursive: true });
  return new Promise((resolve, reject) => {
    const child = spawn('nice', ['-n', NICE, join(root, 'node_modules', '.bin', 'tsx'), '--tsconfig', join(root, 'tsconfig.json'), script], {
      cwd: root,
      env: { ...process.env, VERIFY_OUT: outDir, VERIFY_BASE_URL: `http://127.0.0.1:${port}` },
      stdio: 'inherit',
    });
    child.once('error', reject);
    child.once('exit', (code) => (code === 0 ? resolve() : reject(new VerifyError(`El guion terminó con código ${code}.`))));
  });
}
