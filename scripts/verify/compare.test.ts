import { describe, expect, it } from 'vitest';
import { runCompare, type CompareDeps } from './compare';

const plan = { root: '/work/branch', base: 'abc1234', script: '/tmp/recorrido.mts', outDir: '/tmp/evidencia' };

function fakes(options: { failOn?: string } = {}) {
  const events: string[] = [];
  const running = new Set<string>();
  let peak = 0;
  const step = (name: string) => {
    events.push(name);
    if (options.failOn === name) throw new Error(`falló ${name}`);
  };
  const deps: CompareDeps = {
    resetDirectory: (directory) => void events.push(`reset ${directory}`),
    addWorktree: async (commit) => {
      step(`worktree ${commit}`);
      return '/tmp/alfoli-base';
    },
    removeWorktree: async (path) => step(`remove ${path}`),
    up: async (root) => {
      running.add(root);
      peak = Math.max(peak, running.size);
      step(`up ${root}`);
    },
    down: async (root) => {
      running.delete(root);
      step(`down ${root}`);
    },
    runScript: async (_script, outDir) => step(`run ${outDir}`),
    log: () => undefined,
  };
  return { deps, events, peak: () => peak, running };
}

describe('runCompare', () => {
  it('takes the base shots, shuts that server and its worktree, then takes the branch shots', async () => {
    const { deps, events } = fakes();

    await runCompare(plan, deps);

    expect(events).toEqual([
      'reset /tmp/evidencia/antes',
      'reset /tmp/evidencia/despues',
      'worktree abc1234',
      'up /tmp/alfoli-base',
      'run /tmp/evidencia/antes',
      'down /tmp/alfoli-base',
      'remove /tmp/alfoli-base',
      'up /work/branch',
      'run /tmp/evidencia/despues',
      'down /work/branch',
    ]);
  });

  it('never has two servers up at once', async () => {
    const { deps, peak, running } = fakes();

    await runCompare(plan, deps);

    expect(peak()).toBe(1);
    expect(running.size).toBe(0);
  });

  it('shuts the base server and removes its worktree when the script fails, and skips the branch', async () => {
    const { deps, events } = fakes({ failOn: 'run /tmp/evidencia/antes' });

    await expect(runCompare(plan, deps)).rejects.toThrow('falló run /tmp/evidencia/antes');

    expect(events).toContain('down /tmp/alfoli-base');
    expect(events).toContain('remove /tmp/alfoli-base');
    expect(events.some((event) => event.includes('/work/branch'))).toBe(false);
  });

  it('removes the worktree even when the base server does not come up', async () => {
    const { deps, events } = fakes({ failOn: 'up /tmp/alfoli-base' });

    await expect(runCompare(plan, deps)).rejects.toThrow('falló up /tmp/alfoli-base');

    expect(events).toContain('down /tmp/alfoli-base');
    expect(events).toContain('remove /tmp/alfoli-base');
  });

  it('shuts the branch server when its script fails', async () => {
    const { deps, events, running } = fakes({ failOn: 'run /tmp/evidencia/despues' });

    await expect(runCompare(plan, deps)).rejects.toThrow('falló run /tmp/evidencia/despues');

    expect(events.at(-1)).toBe('down /work/branch');
    expect(running.size).toBe(0);
  });

  it('does not create a worktree when it cannot be added', async () => {
    const { deps, events } = fakes({ failOn: 'worktree abc1234' });

    await expect(runCompare(plan, deps)).rejects.toThrow();

    expect(events.some((event) => event.startsWith('up') || event.startsWith('remove'))).toBe(false);
  });
});
