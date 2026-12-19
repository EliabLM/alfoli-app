import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { auditLog, church as makeChurch, type Church } from '@/test/church';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { createDb } from './db';
import { flags, FlagOffError } from './flags';
import { downloadEnvelopeLegend } from './envelope-legend';
import {
  closeFirstSteps,
  getFirstSteps,
  invitePastor,
  listFunds,
  NotAllowedError,
  openOpeningBalances,
  saveOpeningBalances,
  updateChurchDetails,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const owner = createDb(process.env.DATABASE_URL!);

let a: Church;
let b: Church;

afterAll(async () => {
  await Promise.all([db.$disconnect(), owner.$disconnect(), ownerPool.end(), appPool.end()]);
});

const turnOn = (key: 'first-steps' | 'church-details' | 'envelope-legend', churchId: string) =>
  flags.set(owner, { key, enabled: true, operator: 'ops', churchId });

const doneKeys = async (userId: string) =>
  (await getFirstSteps(db, userId))!.steps.filter((step) => step.done).map((step) => step.key);

const closedAt = async (churchId: string) => {
  const { rows } = await ownerPool.query(`SELECT first_steps_closed_at AS at FROM churches WHERE id = $1`, [churchId]);
  return rows[0].at as Date | null;
};

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  await turnOn('first-steps', a.churchId);
});

describe('reading the first steps', () => {
  it('shows the four steps unmarked to the treasurer of a new church', async () => {
    const view = await getFirstSteps(db, a.treasurerId);
    expect(view).toMatchObject({ doneCount: 0, total: 4, percent: 0, allDone: false });
    expect(view!.steps.map((step) => step.key)).toEqual(['openingBalance', 'pastorInvited', 'churchContact', 'legendDownloaded']);
  });

  it('is nothing while the flag is off, and for the church that does not have it', async () => {
    expect(await getFirstSteps(db, b.treasurerId)).toBeNull();
  });

  it('is nothing for a pastor', async () => {
    expect(await getFirstSteps(db, a.pastorId)).toBeNull();
  });

  it('marks the opening balance once it is saved', async () => {
    const meeting = await openOpeningBalances(db, a.treasurerId, new Date('2027-01-03T20:00:00Z'));
    const [general] = await listFunds(db, a.treasurerId);
    await saveOpeningBalances(db, a.treasurerId, {
      reconciliationId: meeting.id,
      date: '2026-12-27',
      balances: [{ fundId: general.id, accountId: a.cashId, amount: '100.000' }],
    });
    expect(await doneKeys(a.treasurerId)).toEqual(['openingBalance']);
  });

  it('marks the invitation of a pastor as soon as it is sent', async () => {
    await invitePastor(db, a.treasurerId, { email: 'nuevo-pastor@ejemplo.test' });
    expect(await doneKeys(a.treasurerId)).toEqual(['pastorInvited']);
  });

  it('marks the contact once the details of the church are complete', async () => {
    await turnOn('church-details', a.churchId);
    await updateChurchDetails(db, a.treasurerId, {
      name: 'Iglesia A',
      nit: '',
      city: 'Ciudad A',
      address: 'Calle 1 # 2-3',
      phone: '300 000 0001',
      email: 'iglesia-a@ejemplo.test',
      representative: 'Pastor A',
      contact: '',
    });
    expect(await doneKeys(a.treasurerId)).toEqual([]);
    await updateChurchDetails(db, a.treasurerId, {
      name: 'Iglesia A',
      nit: '',
      city: 'Ciudad A',
      address: 'Calle 1 # 2-3',
      phone: '300 000 0001',
      email: 'iglesia-a@ejemplo.test',
      representative: 'Pastor A',
      contact: 'consultas-a@ejemplo.test',
    });
    expect(await doneKeys(a.treasurerId)).toEqual(['churchContact']);
  });

  it('marks the legend once it is downloaded', async () => {
    await turnOn('envelope-legend', a.churchId);
    await downloadEnvelopeLegend(db, a.treasurerId, { kind: 'ENVELOPE', format: 'TEXT', baseUrl: 'https://alfoli.example' });
    expect(await doneKeys(a.treasurerId)).toEqual(['legendDownloaded']);
  });

  it('does not take the invitation or the data of another church', async () => {
    await turnOn('first-steps', b.churchId);
    await invitePastor(db, b.treasurerId, { email: 'otro-pastor@ejemplo.test' });
    expect(await doneKeys(a.treasurerId)).toEqual([]);
    expect(await doneKeys(b.treasurerId)).toEqual(['pastorInvited']);
  });
});

describe('closing the first steps', () => {
  it('is gone for good once the treasurer closes it, and it is in the audit log', async () => {
    await closeFirstSteps(db, a.treasurerId);
    expect(await getFirstSteps(db, a.treasurerId)).toBeNull();
    expect(await closedAt(a.churchId)).toBeInstanceOf(Date);
    expect((await auditLog(a.churchId)).filter((entry) => entry.action === 'church.firstStepsClosed')).toEqual([
      expect.objectContaining({ userId: a.treasurerId, entity: 'Church', entityId: a.churchId }),
    ]);
  });

  it('does not come back when the flag is turned off and on again', async () => {
    await closeFirstSteps(db, a.treasurerId);
    await flags.set(owner, { key: 'first-steps', enabled: false, operator: 'ops', churchId: a.churchId });
    await turnOn('first-steps', a.churchId);
    expect(await getFirstSteps(db, a.treasurerId)).toBeNull();
  });

  it('closing twice keeps the first time and writes one line', async () => {
    await closeFirstSteps(db, a.treasurerId);
    const first = await closedAt(a.churchId);
    await closeFirstSteps(db, a.treasurerId);
    expect(await closedAt(a.churchId)).toEqual(first);
    expect((await auditLog(a.churchId)).filter((entry) => entry.action === 'church.firstStepsClosed')).toHaveLength(1);
  });

  it('closes only the church of the treasurer', async () => {
    await turnOn('first-steps', b.churchId);
    await closeFirstSteps(db, a.treasurerId);
    expect(await getFirstSteps(db, b.treasurerId)).not.toBeNull();
    expect(await closedAt(b.churchId)).toBeNull();
  });

  it('is for the treasurer only', async () => {
    await expect(closeFirstSteps(db, a.pastorId)).rejects.toBeInstanceOf(NotAllowedError);
    expect(await closedAt(a.churchId)).toBeNull();
  });

  it('is rejected while the flag is off', async () => {
    await expect(closeFirstSteps(db, b.treasurerId)).rejects.toBeInstanceOf(FlagOffError);
  });
});
