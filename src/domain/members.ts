import type { Rejection } from './funds';
import { initialsOf, MAX_USER_NAME_LENGTH, normalizeName, planName } from './user-name';

export type MemberType = 'PERSON' | 'FAMILY';

export type Member = {
  id: string;
  name: string;
  type: MemberType;
  active: boolean;
};

export type NewMember = { name: string; type: MemberType; active: true };

export type NewMemberResult = { ok: true; member: NewMember } | Rejection;
export type MemberChangeResult = { ok: true; before: Member; after: Member } | Rejection;

export const MAX_MEMBER_NAME_LENGTH = MAX_USER_NAME_LENGTH;

const reject = (error: string): Rejection => ({ ok: false, errors: [error] });

function cleanName(name: string): string {
  return normalizeName(name).replace(/\s+/g, ' ');
}

const findMember = (members: readonly Member[], id: string) => members.find((member) => member.id === id) ?? null;

const isMemberType = (type: string): type is MemberType => type === 'PERSON' || type === 'FAMILY';

function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');
}

const sameKey = (name: string) => fold(cleanName(name));

export function findSameName<T extends Member>(members: readonly T[], name: string, exceptId?: string): T | null {
  const key = sameKey(name);
  if (!key) return null;
  return members.find((member) => member.id !== exceptId && sameKey(member.name) === key) ?? null;
}

type NameAndType = { ok: true; name: string; type: MemberType } | Rejection;

function planNameAndType(
  members: readonly Member[],
  input: { name: string; type: string },
  editing?: Member,
): NameAndType {
  const kept = editing && normalizeName(input.name) === editing.name;
  const planned = kept ? { ok: true as const, name: editing.name } : planName(input.name, 'Escriba el nombre del miembro.');
  if (!planned.ok) return planned;
  const { name } = planned;
  if (!isMemberType(input.type)) return reject('El tipo del miembro debe ser persona o familia.');
  const same = findSameName(members, name, editing?.id);
  if (same) {
    return reject(
      same.active
        ? 'Ya hay un miembro con ese nombre.'
        : 'Ya hay un miembro con ese nombre, desactivado. Actívelo en vez de crearlo de nuevo.',
    );
  }
  return { ok: true, name, type: input.type };
}

export function planNewMember(members: readonly Member[], input: { name: string; type: string }): NewMemberResult {
  const planned = planNameAndType(members, input);
  if (!planned.ok) return planned;
  return { ok: true, member: { name: planned.name, type: planned.type, active: true } };
}

export function planMemberUpdate(
  members: readonly Member[],
  id: string,
  input: { name: string; type: string },
): MemberChangeResult {
  const member = findMember(members, id);
  if (!member) return reject('El miembro no existe.');
  const planned = planNameAndType(members, input, member);
  if (!planned.ok) return planned;
  return { ok: true, before: member, after: { ...member, name: planned.name, type: planned.type } };
}

export function planMemberActive(members: readonly Member[], id: string, active: boolean): MemberChangeResult {
  const member = findMember(members, id);
  if (!member) return reject('El miembro no existe.');
  return { ok: true, before: member, after: { ...member, active } };
}

export function memberInitialsOf(name: string): string {
  return initialsOf(name.replace(/^Familia\s+/i, ''));
}

const byName = (a: Member, b: Member) => a.name.localeCompare(b.name, 'es');

export function searchMembers(
  members: readonly Member[],
  query: string,
  options?: { activeOnly?: boolean },
): Member[] {
  const words = sameKey(query).split(' ').filter(Boolean);
  const text = words.join(' ');
  const matching = members
    .filter((member) => !options?.activeOnly || member.active)
    .filter((member) => {
      const folded = sameKey(member.name);
      return words.every((word) => folded.includes(word));
    })
    .sort(byName);
  if (!text) return matching;
  const startsWith = (member: Member) => sameKey(member.name).startsWith(text);
  return [...matching.filter(startsWith), ...matching.filter((member) => !startsWith(member))];
}

export function searchTitheMembers(members: readonly Member[], query: string): { found: Member[]; deactivated: Member[] } {
  const matching = searchMembers(members, query);
  const typed = query.trim() !== '';
  return {
    found: matching.filter((member) => member.active),
    deactivated: typed ? matching.filter((member) => !member.active) : [],
  };
}
