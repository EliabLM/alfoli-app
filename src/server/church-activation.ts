import type { Db } from './db';

export class ChurchActivationError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join(' '));
    this.name = 'ChurchActivationError';
  }
}

export type PendingChurch = { id: string; name: string; city: string | null; representative: string | null; registeredAt: Date };

export async function listPendingChurches(owner: Db): Promise<PendingChurch[]> {
  void owner;
  return [];
}

export async function activateChurch(owner: Db, request: { churchId: string; operator: string }): Promise<{ changed: boolean }> {
  void owner;
  void request;
  throw new Error('pendiente');
}
