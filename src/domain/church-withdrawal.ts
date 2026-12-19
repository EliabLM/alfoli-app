import { purgeDate } from './church-details';
import { localDate } from './time';

export function purgeIsDue(withdrawnAt: Date, now: Date): boolean {
  return localDate(now) >= purgeDate(withdrawnAt);
}

export function reactivationIsOpen(withdrawnAt: Date, now: Date): boolean {
  return !purgeIsDue(withdrawnAt, now);
}

export function withdrawalNotice(churchName: string, withdrawnAt: Date): string {
  void churchName;
  void withdrawnAt;
  return '';
}
