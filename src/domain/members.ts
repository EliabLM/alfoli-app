/**
 * Rules for the members catalog (spec #1, stories 15, 16 and 17). Pure: no
 * database or framework. A member is a person or a family, named as it goes
 * in the ledger. Members are deactivated, never deleted, so the history of
 * their tithes stays. The treasury service loads the members of the church,
 * asks these functions what to change and saves the result.
 */

import type { Rejection } from './funds';
import { initialsOf } from './user-name';

export type MemberType = 'PERSON' | 'FAMILY';

export type Member = {
  id: string;
  name: string;
  type: MemberType;
  active: boolean;
};

export type NewMember = { name: string; type: MemberType; active: true };

export type NewMemberResult = { ok: true; member: NewMember } | Rejection;
/** A change to one member: the service saves `after` and logs the change. */
export type MemberChangeResult = { ok: true; before: Member; after: Member } | Rejection;

export const MAX_MEMBER_NAME_LENGTH = 80;

const reject = (error: string): Rejection => ({ ok: false, errors: [error] });

function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

const findMember = (members: readonly Member[], id: string) => members.find((member) => member.id === id) ?? null;

const isMemberType = (type: string): type is MemberType => type === 'PERSON' || type === 'FAMILY';

/** Lower case without accents, to compare what the treasurer types with the ledger name. */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');
}

/** The comparison of two names: no capitals, accents or extra spaces. */
const sameKey = (name: string) => fold(cleanName(name));

/**
 * The member that already has this name (ignoring capitals, accents and extra
 * spaces), deactivated or not. `exceptId` leaves out the member being edited.
 */
export function findSameName<T extends Member>(members: readonly T[], name: string, exceptId?: string): T | null {
  const key = sameKey(name);
  if (!key) return null;
  return members.find((member) => member.id !== exceptId && sameKey(member.name) === key) ?? null;
}

/**
 * Error for a name and type, or null if they can be used. Two members of the
 * church never share a name; if the other one is deactivated, the message says
 * to activate it instead of creating it again (decision of 6 Dec 2026, #46).
 */
function inputError(members: readonly Member[], name: string, type: string, exceptId?: string): string | null {
  if (!name) return 'Falta el nombre del miembro.';
  if (name.length > MAX_MEMBER_NAME_LENGTH) {
    return `El nombre del miembro debe tener como máximo ${MAX_MEMBER_NAME_LENGTH} caracteres.`;
  }
  if (!isMemberType(type)) return 'El tipo del miembro debe ser persona o familia.';
  const same = findSameName(members, name, exceptId);
  if (same) {
    return same.active
      ? 'Ya hay un miembro con ese nombre.'
      : 'Ya hay un miembro con ese nombre, desactivado. Actívelo en vez de crearlo de nuevo.';
  }
  return null;
}

export function planNewMember(members: readonly Member[], input: { name: string; type: string }): NewMemberResult {
  const name = cleanName(input.name);
  const error = inputError(members, name, input.type);
  if (error) return reject(error);
  return { ok: true, member: { name, type: input.type as MemberType, active: true } };
}

export function planMemberUpdate(
  members: readonly Member[],
  id: string,
  input: { name: string; type: string },
): MemberChangeResult {
  const member = findMember(members, id);
  if (!member) return reject('El miembro no existe.');
  const name = cleanName(input.name);
  const error = inputError(members, name, input.type, id);
  if (error) return reject(error);
  return { ok: true, before: member, after: { ...member, name, type: input.type as MemberType } };
}

export function planMemberActive(members: readonly Member[], id: string, active: boolean): MemberChangeResult {
  const member = findMember(members, id);
  if (!member) return reject('El miembro no existe.');
  return { ok: true, before: member, after: { ...member, active } };
}

/**
 * The circle of a member: «Familia Rincón Ortega» → «RO». Every family could
 * start with that word, so it does not count unless it is the whole name.
 */
export function memberInitialsOf(name: string): string {
  return initialsOf(name.replace(/^Familia\s+/i, ''));
}

const byName = (a: Member, b: Member) => a.name.localeCompare(b.name, 'es');

/**
 * Members whose name has every word typed, whatever the capitals and accents.
 * Names that start with the text come first, then the rest by name. An empty
 * search returns everyone by name. `activeOnly` leaves out the deactivated
 * ones, for a new tithe.
 */
export function searchMembers(
  members: readonly Member[],
  query: string,
  options?: { activeOnly?: boolean },
): Member[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const text = words.join(' ');
  const matching = members
    .filter((member) => !options?.activeOnly || member.active)
    .filter((member) => {
      const folded = fold(member.name);
      return words.every((word) => folded.includes(word));
    })
    .sort(byName);
  if (!text) return matching;
  const startsWith = (member: Member) => fold(member.name).startsWith(text);
  return [...matching.filter(startsWith), ...matching.filter((member) => !startsWith(member))];
}

/**
 * The members a tithe can carry for what was typed: only the active ones. The
 * deactivated ones that match come apart, so the form says why they are not
 * offered and where to activate them (ALF-29).
 */
export function searchTitheMembers(members: readonly Member[], query: string): { found: Member[]; deactivated: Member[] } {
  const matching = searchMembers(members, query);
  const typed = query.trim() !== '';
  return {
    found: matching.filter((member) => member.active),
    deactivated: typed ? matching.filter((member) => !member.active) : [],
  };
}
