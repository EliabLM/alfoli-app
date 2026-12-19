import { existsSync, readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';

export type PortHolder = { pid: number; command: string; cwd: string; worktree: string | null };

const LISTEN = '0A';

export function parseListeningInodes(procNetTcp: string, port: number): string[] {
  const wanted = port.toString(16).toUpperCase().padStart(4, '0');
  const inodes: string[] = [];
  for (const line of procNetTcp.split('\n').slice(1)) {
    const columns = line.trim().split(/\s+/);
    if (columns.length < 10) continue;
    const [, local, , state, , , , , , inode] = columns;
    if (state === LISTEN && local.split(':')[1] === wanted) inodes.push(inode);
  }
  return inodes;
}

function readOrEmpty(path: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
}

function worktreeOf(cwd: string): string | null {
  let dir = cwd.replace(/ \(deleted\)$/, '');
  while (dir !== dirname(dir)) {
    if (existsSync(join(dir, '.git'))) return dir;
    dir = dirname(dir);
  }
  return null;
}

function socketsOf(pid: number): Set<string> {
  const sockets = new Set<string>();
  try {
    for (const fd of readdirSync(`/proc/${pid}/fd`)) {
      const target = readlinkSync(`/proc/${pid}/fd/${fd}`);
      const match = /^socket:\[(\d+)\]$/.exec(target);
      if (match) sockets.add(match[1]);
    }
  } catch {
    return sockets;
  }
  return sockets;
}

export function findPortHolder(port: number): PortHolder | null {
  const table = `${readOrEmpty('/proc/net/tcp')}\n${readOrEmpty('/proc/net/tcp6')}`;
  const inodes = new Set(parseListeningInodes(table, port));
  if (inodes.size === 0) return null;
  for (const entry of readdirSync('/proc')) {
    if (!/^\d+$/.test(entry)) continue;
    const pid = Number(entry);
    if (![...socketsOf(pid)].some((inode) => inodes.has(inode))) continue;
    let cwd = '';
    try {
      cwd = readlinkSync(`/proc/${pid}/cwd`);
    } catch {
      cwd = '';
    }
    const command = readOrEmpty(`/proc/${pid}/cmdline`).split('\0').filter(Boolean).join(' ');
    return { pid, command, cwd, worktree: cwd ? worktreeOf(cwd) : null };
  }
  return null;
}

export function describeHolder(port: number, holder: PortHolder): string {
  const where = holder.worktree ? `del worktree ${holder.worktree}` : holder.cwd ? `que corre en ${holder.cwd}` : 'de un directorio que no se pudo leer';
  return `El puerto ${port} ya lo tiene el proceso ${holder.pid} (${holder.command}), ${where}. No lo apagué: si es tuyo, apágalo con «pnpm verify down» desde ese worktree.`;
}
