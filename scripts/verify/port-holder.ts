export type PortHolder = { pid: number; command: string; cwd: string; worktree: string | null };

export function parseListeningInodes(_procNetTcp: string, _port: number): string[] {
  return [];
}

export function findPortHolder(_port: number): PortHolder | null {
  return null;
}

export function describeHolder(_port: number, _holder: PortHolder): string {
  return '';
}
