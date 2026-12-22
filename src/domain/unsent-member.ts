import type { Rejection } from './funds';
import { planNewMember, type Member } from './members';
import type { UnsentItem, UnsentMember } from './unsent';

export function planUnsentMember(members: readonly Member[], item: UnsentMember): { ok: true; member: Member } | Rejection {
  const planned = planNewMember(members, item.input);
  if (!planned.ok) return planned;
  return { ok: true, member: { id: item.submissionId, ...planned.member, unsent: true } };
}

export function unsentMembers(items: readonly UnsentItem[]): Member[] {
  return items.flatMap((item) => (item.kind === 'MEMBER' && item.member ? [item.member] : []));
}

const memberOf = (item: UnsentItem): string | null => ('memberId' in item.input && item.input.memberId ? item.input.memberId : null);

export function repointMember(items: readonly UnsentItem[], from: string, to: string): UnsentItem[] {
  if (from === to) return [...items];
  return items.map((item) => {
    const entry = item.entry?.memberId === from ? { ...item.entry, memberId: to } : item.entry;
    if (memberOf(item) !== from && entry === item.entry) return item;
    const input = memberOf(item) === from ? { ...item.input, memberId: to } : item.input;
    return { ...item, input, ...(entry && { entry }) } as UnsentItem;
  });
}

export function heldBy(item: UnsentItem, items: readonly UnsentItem[]): UnsentItem | null {
  const used = memberOf(item);
  if (!used || item.kind === 'MEMBER') return null;
  return items.find((other) => other.kind === 'MEMBER' && other.submissionId === used && other.errors) ?? null;
}

export function isHeld(item: UnsentItem, items: readonly UnsentItem[]): boolean {
  return heldBy(item, items) !== null;
}

export function sendable(items: readonly UnsentItem[]): UnsentItem[] {
  return items.filter((item) => !item.errors && !isHeld(item, items));
}
