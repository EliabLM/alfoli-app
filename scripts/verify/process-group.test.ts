import { spawn } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { groupMembers, startTimeOf, stopGroup } from './process-group';

const spawned: number[] = [];

function startTree(script: string): number {
  const child = spawn('sh', ['-c', script], { detached: true, stdio: 'ignore' });
  child.unref();
  spawned.push(child.pid!);
  return child.pid!;
}

async function waitFor(check: () => boolean) {
  for (let i = 0; i < 100 && !check(); i++) await new Promise((resolve) => setTimeout(resolve, 50));
}

afterEach(() => {
  for (const pid of spawned.splice(0)) {
    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      continue;
    }
  }
});

describe('groupMembers', () => {
  it('lists the leader and every child that stayed in its group', async () => {
    const pid = startTree('sleep 60 & sleep 60 & wait');
    await waitFor(() => groupMembers(pid).length >= 3);

    const members = groupMembers(pid);

    expect(members).toContain(pid);
    expect(members.length).toBeGreaterThanOrEqual(3);
  });

  it('is empty when the group does not exist', () => {
    expect(groupMembers(2 ** 22 - 3)).toEqual([]);
  });
});

describe('stopGroup', () => {
  it('ends the leader and its children, leaving nobody alive', async () => {
    const pid = startTree('sleep 60 & sleep 60 & wait');
    await waitFor(() => groupMembers(pid).length >= 3);

    const { survivors } = await stopGroup(pid, { graceMs: 2000 });

    expect(survivors).toEqual([]);
    expect(groupMembers(pid)).toEqual([]);
  });

  it('kills what ignores the polite signal once the grace time is over', async () => {
    const pid = startTree(`trap '' TERM; sleep 60 & wait`);
    await waitFor(() => groupMembers(pid).length >= 2);
    await new Promise((resolve) => setTimeout(resolve, 200));

    const { survivors } = await stopGroup(pid, { graceMs: 300 });

    expect(survivors).toEqual([]);
  });

  it('refuses a pid that does not lead its own group, so it never reaches a shell or another job', async () => {
    const child = spawn('sleep', ['60'], { stdio: 'ignore' });
    try {
      await expect(stopGroup(child.pid!)).rejects.toThrow(/no encabeza su grupo/);
      expect(() => process.kill(child.pid!, 0)).not.toThrow();
    } finally {
      child.kill('SIGKILL');
    }
  });
});

describe('startTimeOf', () => {
  it('is the same while the process lives and differs between two processes started apart', async () => {
    const first = startTimeOf(process.pid);
    expect(first).toMatch(/^\d+$/);
    expect(startTimeOf(process.pid)).toBe(first);
    const child = spawn('sleep', ['5'], { stdio: 'ignore' });
    try {
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(startTimeOf(child.pid!)).toMatch(/^\d+$/);
      expect(startTimeOf(child.pid!)).not.toBe(first);
    } finally {
      child.kill('SIGKILL');
    }
  });

  it('is null when the process does not exist', () => {
    expect(startTimeOf(2 ** 22 - 3)).toBeNull();
  });
});
