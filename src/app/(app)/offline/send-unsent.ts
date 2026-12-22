import type { Unsent, UnsentAnswer } from '@/domain/unsent';

export async function sendUnsent(item: Unsent, owner: string): Promise<UnsentAnswer> {
  void item;
  void owner;
  throw new Error('not implemented');
}
