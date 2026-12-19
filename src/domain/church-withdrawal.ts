import { purgeDate } from './church-details';
import { localDate, longDayLabel } from './time';

export function purgeIsDue(withdrawnAt: Date, now: Date): boolean {
  return localDate(now) >= purgeDate(withdrawnAt);
}

export function reactivationIsOpen(withdrawnAt: Date, now: Date): boolean {
  return !purgeIsDue(withdrawnAt, now);
}

export function withdrawalNotice(churchName: string, withdrawnAt: Date): string {
  return `${churchName} ya no usa Alfolí. Sus datos se borran el ${longDayLabel(purgeDate(withdrawnAt))}.`;
}
