import type { ChurchDetailsInput, ChurchStatus } from '@/domain/church-details';
import type { Db } from '../db';

export type ChurchDetailsView = {
  status: ChurchStatus;
  activeSince: Date;
  withdrawnAt: Date | null;
  details: ChurchDetailsInput;
};

export function getChurchDetails(_db: Db, _userId: string): Promise<ChurchDetailsView> {
  return Promise.reject(new Error('Not implemented'));
}

export function updateChurchDetails(_db: Db, _userId: string, _input: ChurchDetailsInput): Promise<ChurchDetailsInput> {
  return Promise.reject(new Error('Not implemented'));
}
