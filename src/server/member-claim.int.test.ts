import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { localDate } from '@/domain/time';
import { asApp, appPool, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import { FlagOffError, flags } from './flags';
import {
  createMember,
  getMemberHistory,
  getMemberPage,
  listMemberSummaries,
  listMembers,
  NotAllowedError,
  setMemberActive,
  setMemberClaim,
  TreasuryError,
  updateMember,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

let a: Church;
let b: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
});

const turnOn = (church: Church) => flags.set(owner, { key: 'member-claim', enabled: true, churchId: church.churchId, operator: 'ops' });
const today = () => localDate(new Date());
const claimLog = async (church: Church) =>
  (await auditLog(church.churchId)).filter((entry) => entry.action.startsWith('member.claim'));
const claimOf = async (church: Church, id: string) =>
  (await listMembers(db, church.treasurerId)).find((member) => member.id === id)?.claimSince;

describe('with the flag off', () => {
  it('refuses to mark and to clear, and an edit that carries the mark', async () => {
    const { id } = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });

    await expect(setMemberClaim(db, a.treasurerId, id, true)).rejects.toBeInstanceOf(FlagOffError);
    await expect(setMemberClaim(db, a.treasurerId, id, false)).rejects.toBeInstanceOf(FlagOffError);
    await expect(updateMember(db, a.treasurerId, id, { name: 'Ana Gómez', type: 'PERSON', claim: true })).rejects.toBeInstanceOf(FlagOffError);
    expect(await claimOf(a, id)).toBeNull();
    expect(await claimLog(a)).toEqual([]);
  });

  it('refuses a church whose flag is off even when another has it on', async () => {
    await turnOn(b);
    const { id } = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });

    await expect(setMemberClaim(db, a.treasurerId, id, true)).rejects.toBeInstanceOf(FlagOffError);
  });

  it('still edits a member that has no mark to carry', async () => {
    const { id } = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });

    await expect(updateMember(db, a.treasurerId, id, { name: 'Ana Gómez Ruiz', type: 'PERSON' })).resolves.toBeDefined();
  });
});

describe('with the flag on', () => {
  beforeEach(async () => {
    await turnOn(a);
  });

  it('starts every member without a mark', async () => {
    await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });

    expect((await listMembers(db, a.treasurerId)).map((member) => member.claimSince)).toEqual([null]);
  });

  it('marks a member from today and logs it with ids and the date only', async () => {
    const { id } = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });

    const marked = await setMemberClaim(db, a.treasurerId, id, true);

    expect(marked.claimSince).toBe(today());
    expect(await claimOf(a, id)).toBe(today());
    expect(await claimLog(a)).toEqual([
      expect.objectContaining({
        userId: a.treasurerId,
        action: 'member.claimSet',
        entity: 'Member',
        entityId: id,
        before: { claimSince: null },
        after: { claimSince: today() },
      }),
    ]);
    expect(JSON.stringify(await auditLog(a.churchId))).not.toMatch(/Ana|Gómez/);
  });

  it('keeps the date and writes nothing when the mark is put again', async () => {
    const { id } = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    await setMemberClaim(db, a.treasurerId, id, true);
    await asApp({ churchId: a.churchId, userId: a.treasurerId }, (client) => client.query(`UPDATE members SET claim_since = '2026-12-12'`));

    await setMemberClaim(db, a.treasurerId, id, true);

    expect(await claimOf(a, id)).toBe('2026-12-12');
    expect(await claimLog(a)).toHaveLength(1);
  });

  it('clears the mark and logs the date it had', async () => {
    const { id } = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    await setMemberClaim(db, a.treasurerId, id, true);

    await setMemberClaim(db, a.treasurerId, id, false);

    expect(await claimOf(a, id)).toBeNull();
    expect((await claimLog(a)).map((entry) => [entry.action, entry.before, entry.after])).toEqual([
      ['member.claimSet', { claimSince: null }, { claimSince: today() }],
      ['member.claimCleared', { claimSince: today() }, { claimSince: null }],
    ]);
  });

  it('writes nothing when a member with no mark is cleared', async () => {
    const { id } = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });

    await setMemberClaim(db, a.treasurerId, id, false);

    expect(await claimLog(a)).toEqual([]);
  });

  it('puts the mark while the member is edited, in one transaction with two log entries', async () => {
    const { id } = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });

    await updateMember(db, a.treasurerId, id, { name: 'Ana Gómez Ruiz', type: 'PERSON', claim: true });

    expect(await claimOf(a, id)).toBe(today());
    expect((await auditLog(a.churchId)).filter((entry) => entry.entity === 'Member').map((entry) => entry.action)).toEqual([
      'member.created',
      'member.updated',
      'member.claimSet',
    ]);
  });

  it('leaves the mark alone when an edit does not carry it', async () => {
    const { id } = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    await setMemberClaim(db, a.treasurerId, id, true);

    await updateMember(db, a.treasurerId, id, { name: 'Ana Gómez Ruiz', type: 'PERSON' });
    await setMemberActive(db, a.treasurerId, id, false);

    expect(await claimOf(a, id)).toBe(today());
    expect(await claimLog(a)).toHaveLength(1);
  });

  it('clears the mark while the member is edited', async () => {
    const { id } = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    await setMemberClaim(db, a.treasurerId, id, true);

    await updateMember(db, a.treasurerId, id, { name: 'Ana Gómez', type: 'PERSON', claim: false });

    expect(await claimOf(a, id)).toBeNull();
    expect((await claimLog(a)).map((entry) => entry.action)).toEqual(['member.claimSet', 'member.claimCleared']);
  });

  it('shows the mark in the page, the summaries and the history', async () => {
    const { id } = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    await setMemberClaim(db, a.treasurerId, id, true);

    expect((await listMemberSummaries(db, a.treasurerId))[0].claimSince).toBe(today());
    expect((await getMemberPage(db, a.treasurerId)).page.rows[0].claimSince).toBe(today());
    expect((await getMemberHistory(db, a.treasurerId, id))!.member.claimSince).toBe(today());
  });

  it('lets a pastor read the mark but not change it', async () => {
    const { id } = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    await setMemberClaim(db, a.treasurerId, id, true);

    expect((await getMemberHistory(db, a.pastorId, id))!.member.claimSince).toBe(today());
    await expect(setMemberClaim(db, a.pastorId, id, false)).rejects.toBeInstanceOf(NotAllowedError);
    await expect(updateMember(db, a.pastorId, id, { name: 'Ana Gómez', type: 'PERSON', claim: false })).rejects.toBeInstanceOf(NotAllowedError);
    expect(await claimOf(a, id)).toBe(today());
  });

  it('does not reach a member of another church', async () => {
    await turnOn(b);
    const { id } = await createMember(db, a.treasurerId, { name: 'Ana Gómez', type: 'PERSON' });
    await setMemberClaim(db, a.treasurerId, id, true);

    await expect(setMemberClaim(db, b.treasurerId, id, false)).rejects.toBeInstanceOf(TreasuryError);
    expect(await claimOf(a, id)).toBe(today());
    expect(await listMembers(db, b.treasurerId)).toEqual([]);
    const seen = await asApp({ churchId: b.churchId, userId: b.treasurerId }, (client) =>
      client.query('SELECT id FROM members WHERE claim_since IS NOT NULL'),
    );
    expect(seen.rows).toEqual([]);
  });
});
