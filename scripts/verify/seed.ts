export type SeededChurch = { churchId: string; treasurerId: string; pastorId: string | null };

export async function seedTestChurch(_appUrl: string, _options: { withPastor?: boolean } = {}): Promise<SeededChurch> {
  return { churchId: '', treasurerId: '', pastorId: null };
}

export async function enableChurchFlags(_ownerUrl: string, _churchId: string, _keys: string[], _operator: string): Promise<void> {}
