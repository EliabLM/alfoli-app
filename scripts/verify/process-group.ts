export function groupMembers(_pgid: number): number[] {
  return [];
}

export async function stopGroup(_pid: number, _options: { graceMs?: number } = {}): Promise<{ survivors: number[] }> {
  return { survivors: [] };
}
