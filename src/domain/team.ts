import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from './church';
import type { Rejection } from './funds';
import { planUserName } from './user-name';

export type TeamRole = 'TREASURER' | 'PASTOR';
export type TeamPerson = { name: string; email: string; role: TeamRole };

export const INVITATION_VALID_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

const reject = (...errors: string[]): Rejection => ({ ok: false, errors });

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export type InvitationContext = {
  team: readonly TeamPerson[];
  pendingEmails: readonly string[];
  hasAccountElsewhere: boolean;
};

export type InvitationResult = { ok: true; email: string } | Rejection;

export function planInvitation(email: string, context: InvitationContext): InvitationResult {
  const clean = normalizeEmail(email);
  if (!clean) return reject('Escriba el correo del pastor.');
  if (!EMAIL_PATTERN.test(clean)) return reject('Revise el correo: le falta algo, como la @ o el final (.com, .co).');

  const person = context.team.find((member) => normalizeEmail(member.email) === clean);
  if (person) {
    return reject(person.role === 'PASTOR' ? `${person.name} ya es pastor en esta iglesia.` : `${person.name} ya está en el equipo.`);
  }
  if (context.pendingEmails.some((pending) => normalizeEmail(pending) === clean)) {
    return reject('Ese correo ya tiene una invitación pendiente. Use «Enviar otra vez».');
  }
  if (context.hasAccountElsewhere) return reject('Ese correo ya tiene una cuenta en Alfolí.');
  return { ok: true, email: clean };
}

export function invitationExpiry(now: Date): Date {
  return new Date(now.getTime() + INVITATION_VALID_DAYS * DAY_MS);
}

export type InvitationStatus = 'pending' | 'expired' | 'accepted';

export function invitationStatus(
  invitation: { expiresAt: Date; acceptedAt: Date | null },
  now: Date,
): InvitationStatus {
  if (invitation.acceptedAt) return 'accepted';
  return now.getTime() >= invitation.expiresAt.getTime() ? 'expired' : 'pending';
}

export type AcceptanceResult = { ok: true; name: string; password: string } | Rejection;

export function planAcceptance(input: { name: string; password: string }): AcceptanceResult {
  const name = planUserName(input.name);
  const { password } = input;
  const errors = name.ok ? [] : [...name.errors];
  if (password.length < MIN_PASSWORD_LENGTH) {
    errors.push(`La clave debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    errors.push(`La clave debe tener como máximo ${MAX_PASSWORD_LENGTH} caracteres.`);
  }
  if (!name.ok || errors.length > 0) return { ok: false, errors };
  return { ok: true, name: name.name, password };
}
