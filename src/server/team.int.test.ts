import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church, type Church } from '@/test/church';
import { auth } from './auth';
import { createDb } from './db';
import {
  acceptInvitation,
  findInvitation,
  invitePastor,
  listTeam,
  NotAllowedError,
  resendInvitation,
  TreasuryError,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

let a: Church;
let b: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await church(db, 'Iglesia A');
  b = await church(db, 'Iglesia B');
});

const EMAIL = 'elena@ejemplo.test';
/** Forced row level security applies to the owner too, so the update runs inside the church. */
const expire = (church: Church, ago: string) =>
  asApp({ churchId: church.churchId }, (client) =>
    client.query(`UPDATE invitations SET expires_at = now() - interval '${ago}'`),
  );
const log = async (churchId: string) => (await auditLog(churchId)).filter((entry) => entry.action.startsWith('invitation.'));

describe('invitePastor', () => {
  it('lets the treasurer invite a pastor by email and lists the invitation as pending', async () => {
    const invitation = await invitePastor(db, a.treasurerId, { email: ` ${EMAIL.toUpperCase()} ` });

    expect(invitation).toEqual({ id: expect.any(String), token: expect.stringMatching(/^[\w-]{40,}$/) });
    const team = await listTeam(db, a.treasurerId);
    expect(team.invitations).toEqual([
      { id: invitation.id, email: EMAIL, status: 'pending', createdAt: expect.any(Date), expiresAt: expect.any(Date) },
    ]);
    expect(team.invitations[0].expiresAt.getTime() - team.invitations[0].createdAt.getTime()).toBeGreaterThan(
      6.99 * 24 * 3600 * 1000,
    );
    expect(team.people.map((person) => person.role).sort()).toEqual(['PASTOR', 'TREASURER']);
  });

  it('records the invitation in the audit log with ids only: no email, no token', async () => {
    const invitation = await invitePastor(db, a.treasurerId, { email: EMAIL });

    const entries = await log(a.churchId);
    expect(entries).toEqual([
      {
        userId: a.treasurerId,
        action: 'invitation.created',
        entity: 'Invitation',
        entityId: invitation.id,
        before: null,
        after: { role: 'PASTOR' },
      },
    ]);
    expect(JSON.stringify(entries)).not.toContain('elena');
    expect(JSON.stringify(entries)).not.toContain(invitation.token);
  });

  it('never stores the token itself, only its hash', async () => {
    const invitation = await invitePastor(db, a.treasurerId, { email: EMAIL });

    const { rows } = await asApp({ churchId: a.churchId }, (client) => client.query('SELECT token_hash FROM invitations'));
    expect(rows).toHaveLength(1);
    expect(rows[0].token_hash).not.toContain(invitation.token);
  });

  it('rejects a pastor, who only reads', async () => {
    await expect(invitePastor(db, a.pastorId, { email: EMAIL })).rejects.toBeInstanceOf(NotAllowedError);

    expect((await listTeam(db, a.treasurerId)).invitations).toEqual([]);
    expect(await log(a.churchId)).toEqual([]);
  });

  it('rejects a wrong email, a pastor already in the team and a second invitation, saving and logging nothing', async () => {
    await invitePastor(db, a.treasurerId, { email: EMAIL });
    const people = (await listTeam(db, a.treasurerId)).people;
    const pastor = people.find((person) => person.role === 'PASTOR')!;

    await expect(invitePastor(db, a.treasurerId, { email: 'elena@ejemplo' })).rejects.toBeInstanceOf(TreasuryError);
    await expect(invitePastor(db, a.treasurerId, { email: pastor.email })).rejects.toMatchObject({
      errors: [`${pastor.name} ya es pastor en esta iglesia.`],
    });
    await expect(invitePastor(db, a.treasurerId, { email: EMAIL })).rejects.toMatchObject({
      errors: ['Ese correo ya tiene una invitación pendiente. Use «Enviar otra vez».'],
    });
    expect((await listTeam(db, a.treasurerId)).invitations).toHaveLength(1);
    expect(await log(a.churchId)).toHaveLength(1);
  });

  it('rejects an email that already has an account in another church', async () => {
    const other = (await listTeam(db, b.treasurerId)).people.find((person) => person.role === 'PASTOR')!;

    await expect(invitePastor(db, a.treasurerId, { email: other.email })).rejects.toMatchObject({
      errors: ['Ese correo ya tiene una cuenta en Alfolí.'],
    });
  });
});

describe('resendInvitation', () => {
  it('gives a new link and a new 7 days, and the old link stops working', async () => {
    const first = await invitePastor(db, a.treasurerId, { email: EMAIL });

    const second = await resendInvitation(db, a.treasurerId, first.id);

    expect(second.id).toBe(first.id);
    expect(second.token).not.toBe(first.token);
    expect(await findInvitation(db, first.token)).toBeNull();
    expect(await findInvitation(db, second.token)).toMatchObject({ email: EMAIL, status: 'pending' });
    expect((await log(a.churchId)).map((entry) => entry.action)).toEqual(['invitation.created', 'invitation.resent']);
  });

  it('brings back an expired invitation', async () => {
    const first = await invitePastor(db, a.treasurerId, { email: EMAIL });
    await expire(a, '1 day');
    expect((await listTeam(db, a.treasurerId)).invitations[0].status).toBe('expired');

    const second = await resendInvitation(db, a.treasurerId, first.id);

    expect((await listTeam(db, a.treasurerId)).invitations[0].status).toBe('pending');
    expect(await findInvitation(db, second.token)).toMatchObject({ status: 'pending' });
  });

  it('rejects a pastor, and an invitation of another church', async () => {
    const invitation = await invitePastor(db, a.treasurerId, { email: EMAIL });

    await expect(resendInvitation(db, a.pastorId, invitation.id)).rejects.toBeInstanceOf(NotAllowedError);
    await expect(resendInvitation(db, b.treasurerId, invitation.id)).rejects.toBeInstanceOf(TreasuryError);
  });
});

describe('findInvitation', () => {
  it('tells the page of the link which church invites and to which email', async () => {
    const invitation = await invitePastor(db, a.treasurerId, { email: EMAIL });

    expect(await findInvitation(db, invitation.token)).toEqual({
      status: 'pending',
      email: EMAIL,
      churchName: 'Iglesia A',
      invitedBy: 'Tesorero Iglesia A',
    });
  });

  it('knows nothing of a token that does not exist', async () => {
    expect(await findInvitation(db, 'x'.repeat(43))).toBeNull();
  });

  it('says an invitation past its 7 days is expired', async () => {
    const invitation = await invitePastor(db, a.treasurerId, { email: EMAIL });
    await expire(a, '1 second');

    expect(await findInvitation(db, invitation.token)).toMatchObject({ status: 'expired' });
  });
});

describe('acceptInvitation', () => {
  const input = { name: 'Elena  Ejemplo', password: 'clave-segura-123' };

  it('creates the pastor, who signs in with the email and the clave they chose', async () => {
    const invitation = await invitePastor(db, a.treasurerId, { email: EMAIL });

    const accepted = await acceptInvitation(db, invitation.token, input);

    expect(accepted).toEqual({ userId: expect.any(String), email: EMAIL });
    const signedIn = await auth.api.signInEmail({ body: { email: EMAIL, password: input.password } });
    expect(signedIn.user).toMatchObject({ id: accepted.userId, name: 'Elena Ejemplo', email: EMAIL });
    const team = await listTeam(db, accepted.userId);
    expect(team.people).toContainEqual(
      expect.objectContaining({ userId: accepted.userId, name: 'Elena Ejemplo', email: EMAIL, role: 'PASTOR' }),
    );
    expect(team.invitations).toEqual([]);
  });

  it('records the acceptance in the audit log on the membership, with ids only', async () => {
    const invitation = await invitePastor(db, a.treasurerId, { email: EMAIL });

    const accepted = await acceptInvitation(db, invitation.token, input);

    const membership = (await listTeam(db, accepted.userId)).people.find((person) => person.userId === accepted.userId)!;
    const entries = (await log(a.churchId)).filter((entry) => entry.action === 'invitation.accepted');
    expect(entries).toEqual([
      {
        userId: accepted.userId,
        action: 'invitation.accepted',
        entity: 'Membership',
        entityId: membership.membershipId,
        before: null,
        after: { invitationId: invitation.id, role: 'PASTOR' },
      },
    ]);
    expect(JSON.stringify(entries)).not.toMatch(/elena|clave/i);
  });

  it('works once: the link is used', async () => {
    const invitation = await invitePastor(db, a.treasurerId, { email: EMAIL });
    await acceptInvitation(db, invitation.token, input);

    await expect(acceptInvitation(db, invitation.token, input)).rejects.toMatchObject({
      errors: ['Esta invitación ya no sirve: venció o ya se usó.'],
    });
    expect(await findInvitation(db, invitation.token)).toMatchObject({ status: 'accepted' });
  });

  it('refuses an expired invitation without creating anyone', async () => {
    const invitation = await invitePastor(db, a.treasurerId, { email: EMAIL });
    await expire(a, '1 second');

    await expect(acceptInvitation(db, invitation.token, input)).rejects.toBeInstanceOf(TreasuryError);

    const { rows } = await ownerPool.query('SELECT 1 FROM users WHERE email = $1', [EMAIL]);
    expect(rows).toEqual([]);
  });

  it('refuses an unknown token', async () => {
    await expect(acceptInvitation(db, 'x'.repeat(43), input)).rejects.toBeInstanceOf(TreasuryError);
  });

  it('refuses an invalid name with the rule that failed, creating nobody, and the link stays usable', async () => {
    const invitation = await invitePastor(db, a.treasurerId, { email: EMAIL });

    await expect(acceptInvitation(db, invitation.token, { ...input, name: 'Elena 2' })).rejects.toMatchObject({
      errors: ['El nombre no puede llevar números.'],
    });

    const { rows } = await ownerPool.query('SELECT 1 FROM users WHERE email = $1', [EMAIL]);
    expect(rows).toEqual([]);
    expect(await findInvitation(db, invitation.token)).toMatchObject({ status: 'pending' });
  });

  it('saves a valid name normalized, even if another user already has it', async () => {
    const invitation = await invitePastor(db, a.treasurerId, { email: EMAIL });

    // The treasurer of this church is «Tesorero Iglesia A».
    const accepted = await acceptInvitation(db, invitation.token, { ...input, name: '  Tesorero   Iglesia A ' });
    const other = await invitePastor(db, a.treasurerId, { email: 'otro@ejemplo.test' });
    const curly = await acceptInvitation(db, other.token, { ...input, name: 'Rosa  D’Alessandro' });

    const { people } = await listTeam(db, a.treasurerId);
    expect(people.filter((person) => person.name === 'Tesorero Iglesia A')).toHaveLength(2);
    expect(people).toContainEqual(expect.objectContaining({ userId: accepted.userId, name: 'Tesorero Iglesia A' }));
    expect(people).toContainEqual(expect.objectContaining({ userId: curly.userId, name: "Rosa D'Alessandro" }));
  });

  it('asks for the name and a clave of 8 characters, and the link stays usable', async () => {
    const invitation = await invitePastor(db, a.treasurerId, { email: EMAIL });

    await expect(acceptInvitation(db, invitation.token, { name: '', password: 'corta' })).rejects.toMatchObject({
      errors: ['Escriba su nombre.', 'La clave debe tener al menos 8 caracteres.'],
    });

    expect(await findInvitation(db, invitation.token)).toMatchObject({ status: 'pending' });
    await expect(acceptInvitation(db, invitation.token, input)).resolves.toMatchObject({ email: EMAIL });
  });
});

describe('one church does not see the invitations of another', () => {
  it('lists only the team and the invitations of its own church', async () => {
    await invitePastor(db, a.treasurerId, { email: EMAIL });

    const team = await listTeam(db, b.treasurerId);

    expect(team.invitations).toEqual([]);
    expect(team.people.map((person) => person.userId).sort()).toEqual([b.pastorId, b.treasurerId].sort());
  });

  it('shows no invitation to a transaction of another church or of no church', async () => {
    await invitePastor(db, a.treasurerId, { email: EMAIL });

    const ofB = await asApp({ churchId: b.churchId }, (client) => client.query('SELECT id FROM invitations'));
    const ofNone = await asApp({}, (client) => client.query('SELECT id FROM invitations'));

    expect(ofB.rows).toEqual([]);
    expect(ofNone.rows).toEqual([]);
  });
});
