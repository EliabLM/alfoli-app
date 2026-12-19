import type { Db } from './db';

export class ChurchWithdrawalError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join(' '));
    this.name = 'ChurchWithdrawalError';
  }
}

export const WITHDRAWAL_DIR_VARIABLE = 'ALFOLI_WITHDRAWAL_DIR';

export function withdrawalDirectoryFrom(env: Record<string, string | undefined>): string {
  void env;
  throw new Error('not implemented');
}

export type WithdrawRequest = { churchId: string; operator: string; directory: string; now?: Date };
export type Withdrawal = { filePath: string; purgeOn: string };

export async function withdrawChurch(owner: Db, request: WithdrawRequest): Promise<Withdrawal> {
  void owner;
  void request;
  throw new Error('not implemented');
}

export type ReactivateRequest = { churchId: string; operator: string; now?: Date };

export async function reactivateChurch(owner: Db, request: ReactivateRequest): Promise<void> {
  void owner;
  void request;
  throw new Error('not implemented');
}

export type PurgeRequest = { churchId: string; operator: string; now?: Date };
export type Purge = { rows: Record<string, number>; users: number };

export async function purgeChurch(owner: Db, request: PurgeRequest): Promise<Purge> {
  void owner;
  void request;
  throw new Error('not implemented');
}
