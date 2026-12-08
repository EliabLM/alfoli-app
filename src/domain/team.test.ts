import { describe, expect, it } from 'vitest';
import {
  INVITATION_VALID_DAYS,
  invitationExpiry,
  invitationStatus,
  planAcceptance,
  planInvitation,
  type TeamPerson,
} from './team';

const team: TeamPerson[] = [
  { name: 'Ana Prueba', email: 'ana@ejemplo.test', role: 'TREASURER' },
  { name: 'Samuel Ejemplo', email: 'samuel@ejemplo.test', role: 'PASTOR' },
];
const NONE = { team: [], pendingEmails: [], hasAccountElsewhere: false };

describe('planInvitation', () => {
  it('accepts a new email and keeps it lower case without spaces', () => {
    expect(planInvitation('  Elena@Ejemplo.TEST ', NONE)).toEqual({ ok: true, email: 'elena@ejemplo.test' });
  });

  it('asks for the email when it is empty', () => {
    expect(planInvitation('   ', NONE)).toEqual({ ok: false, errors: ['Escriba el correo del pastor.'] });
  });

  it('rejects an email that lacks the @ or the end', () => {
    const message = 'Revise el correo: le falta algo, como la @ o el final (.com, .co).';
    expect(planInvitation('elena.ejemplo.test', NONE)).toEqual({ ok: false, errors: [message] });
    expect(planInvitation('elena@ejemplo', NONE)).toEqual({ ok: false, errors: [message] });
  });

  it('rejects a pastor who is already in the team, whatever the capitals', () => {
    expect(planInvitation('SAMUEL@ejemplo.test', { ...NONE, team })).toEqual({
      ok: false,
      errors: ['Samuel Ejemplo ya es pastor en esta iglesia.'],
    });
  });

  it('rejects the treasurer, who is already in the team', () => {
    expect(planInvitation('ana@ejemplo.test', { ...NONE, team })).toEqual({
      ok: false,
      errors: ['Ana Prueba ya está en el equipo.'],
    });
  });

  it('rejects an email with a pending invitation and points to sending it again', () => {
    expect(planInvitation('Elena@ejemplo.test', { ...NONE, pendingEmails: ['elena@ejemplo.test'] })).toEqual({
      ok: false,
      errors: ['Ese correo ya tiene una invitación pendiente. Use «Enviar otra vez».'],
    });
  });

  it('rejects an email that already has an account elsewhere in Alfolí', () => {
    expect(planInvitation('otra@ejemplo.test', { ...NONE, hasAccountElsewhere: true })).toEqual({
      ok: false,
      errors: ['Ese correo ya tiene una cuenta en Alfolí.'],
    });
  });
});

describe('invitation validity', () => {
  const now = new Date('2026-12-06T15:00:00.000Z');

  it('lasts 7 days', () => {
    expect(INVITATION_VALID_DAYS).toBe(7);
    expect(invitationExpiry(now).toISOString()).toBe('2026-12-13T15:00:00.000Z');
  });

  it('is pending until its expiry, then expired', () => {
    const expiresAt = invitationExpiry(now);
    expect(invitationStatus({ expiresAt, acceptedAt: null }, new Date('2026-12-13T14:59:59.999Z'))).toBe('pending');
    expect(invitationStatus({ expiresAt, acceptedAt: null }, new Date('2026-12-13T15:00:00.000Z'))).toBe('expired');
  });

  it('once accepted it is used, even if it would have expired', () => {
    const expiresAt = invitationExpiry(now);
    expect(invitationStatus({ expiresAt, acceptedAt: now }, new Date('2027-01-01T00:00:00.000Z'))).toBe('accepted');
  });
});

describe('planAcceptance', () => {
  it('accepts a name and a clave of 8 characters or more, with the name tidied', () => {
    expect(planAcceptance({ name: '  Elena   Ejemplo ', password: 'clavesegura' })).toEqual({
      ok: true,
      name: 'Elena Ejemplo',
      password: 'clavesegura',
    });
  });

  it('asks for the name and the clave, treating the user as usted', () => {
    expect(planAcceptance({ name: ' ', password: 'corta' })).toEqual({
      ok: false,
      errors: ['Escriba su nombre.', 'La clave debe tener al menos 8 caracteres.'],
    });
  });

  it('applies the rule of the name, before what the clave lacks', () => {
    expect(planAcceptance({ name: 'ana_perez', password: 'corta' })).toEqual({
      ok: false,
      errors: [
        'El nombre solo puede llevar letras, espacios, guion y apóstrofo.',
        'La clave debe tener al menos 8 caracteres.',
      ],
    });
    expect(planAcceptance({ name: 'D’Alessandro', password: 'clavesegura' })).toMatchObject({ name: "D'Alessandro" });
  });

  it('refuses a clave over 128 characters', () => {
    expect(planAcceptance({ name: 'Elena', password: 'x'.repeat(129) })).toEqual({
      ok: false,
      errors: ['La clave debe tener como máximo 128 caracteres.'],
    });
  });
});
