import type { Member } from './members';
import type { Rejection } from './funds';
import type { UnsentItem, UnsentMember } from './unsent';

export function planUnsentMember(members: readonly Member[], item: UnsentMember): { ok: true; member: Member } | Rejection {
  void members;
  void item;
  throw new Error('not implemented');
}

export function unsentMembers(items: readonly UnsentItem[]): Member[] {
  void items;
  return [];
}

export function repointMember(items: readonly UnsentItem[], from: string, to: string): UnsentItem[] {
  void from;
  void to;
  return [...items];
}

export function heldBy(item: UnsentItem, items: readonly UnsentItem[]): UnsentItem | null {
  void item;
  void items;
  return null;
}

export function isHeld(item: UnsentItem, items: readonly UnsentItem[]): boolean {
  return heldBy(item, items) !== null;
}

export function sendable(items: readonly UnsentItem[]): UnsentItem[] {
  return [...items];
}
