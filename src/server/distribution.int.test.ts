import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { DistributionLineInput } from '@/domain/distribution';
import { appPool, asApp, ownerPool, resetDatabase } from '@/test/db';
import { addAccount, auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  createFund,
  createLineItem,
  createMoneyAccount,
  deleteLineItem,
  deleteMinistry,
  createMinistry,
  getReconciliations,
  listAuditLog,
  listFunds,
  listLineItems,
  listMinistries,
  NotAllowedError,
  openOpeningBalances,
  openReconciliation,
  recordExpense,
  recordIncome,
  saveDistribution,
  setLineItemActive,
  setMinistryActive,
  setMoneyAccountActive,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const PESO = 100n;
const pesos = (amount: number) => BigInt(amount) * PESO;

let a: Church;
let b: Church;
let pastorNequi: string;
let generalId: string;
let administrationId: string;
let items: Record<string, string>;
let meeting: { id: string };

const MEETING = new Date('2026-12-16T20:00:00Z');
const NEXT_MEETING = new Date('2026-12-31T20:00:00Z');

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  pastorNequi = await addAccount(a, 'Nequi del pastor');
  generalId = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  administrationId = (await listMinistries(db, a.treasurerId)).find((ministry) => ministry.kind === 'ADMINISTRATION')!.id;
  await createFund(db, a.treasurerId, { name: 'Gabinete infantil' });
  await createLineItem(db, a.treasurerId, { name: 'Arriendo' });
  items = Object.fromEntries((await listLineItems(db, a.treasurerId)).map((item) => [item.name, item.id]));

  await income('3.250.000', a.cashId, 'TITHE');
  await income('2.637.500', a.nequiId, 'OFFERING');
  await income('1.400.000', pastorNequi, 'OFFERING');
  await recordExpense(db, a.treasurerId, {
    date: '2026-12-14',
    concept: 'Bombillos',
    amount: '50.000',
    fundId: generalId,
    accountId: a.cashId,
    ministryId: administrationId,
    lineItemId: items['Otros gastos'],
    relatedParty: false,
  });
  meeting = await openReconciliation(db, a.treasurerId, MEETING);
});

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

async function income(amount: string, accountId: string, incomeClass: 'TITHE' | 'OFFERING') {
  await recordIncome(db, a.treasurerId, {
    date: '2026-12-13',
    concept: incomeClass === 'TITHE' ? 'Diezmo' : 'Ofrenda',
    amount,
    fundId: generalId,
    accountId,
    incomeClass,
    anonymous: incomeClass === 'TITHE',
  });
}

const distribution = async (userId = a.treasurerId) => (await getReconciliations(db, userId)).open!.distribution!;

const line = (lineItemId: string, parts: [string, string][], extra: Partial<DistributionLineInput> = {}): DistributionLineInput => ({
  id: randomUUID(),
  lineItemId,
  concept: '',
  ministryId: null,
  parts: parts.map(([accountId, amount]) => ({ accountId, amount })),
  ...extra,
});

const save = (lines: DistributionLineInput[], reconciliationId = meeting.id, userId = a.treasurerId) =>
  saveDistribution(db, userId, { reconciliationId, lines });

const close = (reconciliationId = meeting.id) => closeReconciliation(db, a.treasurerId, { reconciliationId, attendeeIds: [a.treasurerId] });

const shown = (lines: { lineItemId: string; concept: string; ministryId: string | null; parts: { accountId: string; amount: bigint }[] }[]) =>
  lines.map(({ lineItemId, concept, ministryId, parts }) => ({ lineItemId, concept, ministryId, parts }));

const asTyped = (lines: Awaited<ReturnType<typeof distribution>>['lines']) =>
  lines.map((copy) => ({ ...copy, parts: copy.parts.map((part) => ({ accountId: part.accountId, amount: String(part.amount / PESO) })) }));

describe('the distribution of the open reconciliation', () => {
  it('shows what the fund General holds in each account, the loose expenses taken off', async () => {
    expect((await distribution()).available).toEqual([
      { accountId: a.cashId, name: 'Efectivo', available: pesos(3_200_000) },
      { accountId: a.nequiId, name: 'Nequi del tesorero', available: pesos(2_637_500) },
      { accountId: pastorNequi, name: 'Nequi del pastor', available: pesos(1_400_000) },
    ]);
  });

  it('starts the first one with the tithe of tithes proposed and every other active line item in zero, but Otros gastos, and has not saved it', async () => {
    const first = await distribution();

    expect(first.saved).toBe(false);
    expect(first.fromPrevious).toBe(false);
    expect(shown(first.lines)).toEqual([
      { lineItemId: items['Diezmo de diezmos'], concept: '', ministryId: null, parts: [{ accountId: a.cashId, amount: pesos(325_000) }] },
      { lineItemId: items['Nómina'], concept: '', ministryId: administrationId, parts: [{ accountId: a.cashId, amount: 0n }] },
      { lineItemId: items['Arriendo'], concept: '', ministryId: administrationId, parts: [{ accountId: a.cashId, amount: 0n }] },
      { lineItemId: items['Gabinete infantil'], concept: '', ministryId: null, parts: [{ accountId: a.cashId, amount: 0n }] },
    ]);
    expect(first.lineItems.map((item) => item.name)).toEqual(['Diezmo de diezmos', 'Nómina', 'Arriendo', 'Gabinete infantil', 'Otros gastos']);
    expect(first.lineItems.find((item) => item.name === 'Gabinete infantil')).toMatchObject({ type: 'TRANSFER', toFundName: 'Gabinete infantil' });
  });

  it('keeps what the treasurer leaves while the reconciliation is open, and it is there when they come back', async () => {
    const lines = [
      line(items['Nómina'], [[a.cashId, '1.800.000']], { concept: 'Pastor Samuel Ortiz' }),
      line(items['Arriendo'], [[pastorNequi, '1.200.000']], { concept: 'Arriendo del templo' }),
      line(items['Gabinete infantil'], [[a.cashId, '']]),
    ];
    await save(lines);

    const kept = await distribution();
    expect(kept.saved).toBe(true);
    expect(kept.lines.map((saved) => saved.id)).toEqual(lines.map((saved) => saved.id));
    expect(shown(kept.lines)).toEqual([
      { lineItemId: items['Nómina'], concept: 'Pastor Samuel Ortiz', ministryId: administrationId, parts: [{ accountId: a.cashId, amount: pesos(1_800_000) }] },
      { lineItemId: items['Arriendo'], concept: 'Arriendo del templo', ministryId: administrationId, parts: [{ accountId: pastorNequi, amount: pesos(1_200_000) }] },
      { lineItemId: items['Gabinete infantil'], concept: '', ministryId: null, parts: [{ accountId: a.cashId, amount: 0n }] },
    ]);
    expect((await getReconciliations(db, a.treasurerId)).open!.pending).toHaveLength(4);
  });

  it('logs each line added, changed and removed, and nothing when nothing changed', async () => {
    const rent = line(items['Arriendo'], [[pastorNequi, '1.200.000']], { concept: 'Arriendo' });
    const payroll = line(items['Nómina'], [[a.cashId, '400.000']], { concept: 'Tesorera' });
    await save([rent, payroll]);
    await save([{ ...rent, parts: [{ accountId: a.cashId, amount: '1.250.000' }] }]);
    await save([{ ...rent, parts: [{ accountId: a.cashId, amount: '1.250.000' }] }]);

    const logged = (await auditLog(a.churchId)).filter((entry) => entry.action.startsWith('reconciliation.distribution'));
    expect(logged.map(({ action, entity, entityId }) => ({ action, entity, entityId }))).toEqual([
      { action: 'reconciliation.distributionLineAdded', entity: 'Reconciliation', entityId: meeting.id },
      { action: 'reconciliation.distributionLineAdded', entity: 'Reconciliation', entityId: meeting.id },
      { action: 'reconciliation.distributionLineChanged', entity: 'Reconciliation', entityId: meeting.id },
      { action: 'reconciliation.distributionLineRemoved', entity: 'Reconciliation', entityId: meeting.id },
    ]);
    expect(logged[2]).toMatchObject({
      before: { lineId: rent.id, lineItemId: items['Arriendo'], accountId: pastorNequi, amount: '1200000.00' },
      after: { lineId: rent.id, lineItemId: items['Arriendo'], accountId: a.cashId, amount: '1250000.00' },
    });
    expect(logged[3]).toMatchObject({ before: { lineId: payroll.id, concept: 'Tesorera' }, after: null });

    const [removed, changed] = (await listAuditLog(db, a.pastorId)).rows;
    expect(removed.label.sentence).toBe('quitó una línea del reparto');
    expect(changed.what).toBe('Quincena del 15-dic-2026');
    expect(changed.changes[0]).toEqual({ field: 'Rubro', before: 'Arriendo', after: 'Arriendo' });
    expect(changed.changes.slice(1)).toEqual(
      expect.arrayContaining([
        { field: 'Cuenta', before: 'Nequi del pastor', after: 'Efectivo' },
        { field: 'Monto', before: '$1.200.000', after: '$1.250.000' },
      ]),
    );
    expect(changed.changes).toHaveLength(3);
  });

  it('names the accounts of each part of a line divided between accounts in the audit log', async () => {
    await save([line(items['Nómina'], [[a.cashId, '1.800.000'], [a.nequiId, '1.200.000']], { concept: 'Pastor Samuel Ortiz' })]);

    const [added] = (await listAuditLog(db, a.treasurerId)).rows;
    expect(added.changes).toContainEqual({ field: 'Cuentas y montos', before: null, after: 'Efectivo $1.800.000 + Nequi del tesorero $1.200.000' });
  });

  it('keeps in what is left an account deactivated while a line has a part in it', async () => {
    const spare = await createMoneyAccount(db, a.treasurerId, { name: 'Nequi de reserva' });
    await save([line(items['Arriendo'], [[spare.id, '50.000']], { concept: 'Arriendo' })]);
    await setMoneyAccountActive(db, a.treasurerId, spare.id, false);

    expect((await distribution()).available.at(-1)).toEqual({ accountId: spare.id, name: 'Nequi de reserva', available: 0n });
  });

  it('is read by the pastor, who cannot change it', async () => {
    await save([line(items['Arriendo'], [[pastorNequi, '1.200.000']], { concept: 'Arriendo' })]);

    expect(shown((await distribution(a.pastorId)).lines)).toEqual(shown((await distribution()).lines));
    await expect(save([], meeting.id, a.pastorId)).rejects.toThrow(NotAllowedError);
  });

  it('takes nothing of another church and is not seen by it', async () => {
    const theirs = (await listLineItems(db, b.treasurerId)).find((item) => item.kind === 'PAYROLL')!;
    await expect(save([line(theirs.id, [[a.cashId, '1']])])).rejects.toThrow('El rubro no existe.');
    await expect(save([line(items['Arriendo'], [[b.cashId, '1']])])).rejects.toThrow('La cuenta no existe.');

    await save([line(items['Arriendo'], [[a.cashId, '1.000']])]);
    const seenByB = await asApp({ churchId: b.churchId }, async (client) => ({
      lines: (await client.query('SELECT id FROM distribution_lines')).rowCount,
      parts: (await client.query('SELECT id FROM distribution_parts')).rowCount,
    }));
    expect(seenByB).toEqual({ lines: 0, parts: 0 });
    await expect(save([], meeting.id, b.treasurerId)).rejects.toThrow('No hay una conciliación abierta.');
  });

  it('keeps a line item, or a ministry, a distribution uses from being deleted', async () => {
    const youth = await createMinistry(db, a.treasurerId, { name: 'Jóvenes' });
    const sound = await createLineItem(db, a.treasurerId, { name: 'Sonido' });
    await save([line(sound.id, [[a.cashId, '0']], { ministryId: youth.id })]);

    await expect(deleteLineItem(db, a.treasurerId, sound.id)).rejects.toThrow('El rubro «Sonido» está en un reparto: no se puede borrar, solo desactivar.');
    await expect(deleteMinistry(db, a.treasurerId, youth.id)).rejects.toThrow(
      'El ministerio «Jóvenes» está en un reparto: no se puede borrar, solo desactivar.',
    );
  });

  it('saves the first one when the ministry of a line item was deactivated (issue 271)', async () => {
    const praise = await createMinistry(db, a.treasurerId, { name: 'Alabanzas' });
    const sound = await createLineItem(db, a.treasurerId, { name: 'Sonido', ministryId: praise.id });
    await setMinistryActive(db, a.treasurerId, praise.id, false);

    await save(asTyped((await distribution()).lines));

    const saved = await distribution();
    expect(saved.saved).toBe(true);
    expect(saved.lines.find((copy) => copy.lineItemId === sound.id)?.ministryId).toBe(administrationId);
  });
});

describe('the template of the next distribution', () => {
  it('copies the last closed one but its lines of Otros gastos, with lines in zero and without the deactivated line items', async () => {
    const sound = await createLineItem(db, a.treasurerId, { name: 'Sonido' });
    await save([
      line(items['Diezmo de diezmos'], [[a.cashId, '144.000']]),
      line(items['Nómina'], [[a.cashId, '1.800.000']], { concept: 'Pastor Samuel Ortiz' }),
      line(items['Nómina'], [[a.nequiId, '400.000']], { concept: 'Tesorera Lucía Vargas' }),
      line(items['Gabinete infantil'], [[a.cashId, '0']]),
      line(items['Otros gastos'], [[a.cashId, '150.000']], { concept: 'Ayuda por calamidad' }),
      line(sound.id, [[pastorNequi, '20.000']], { concept: 'Cables' }),
    ]);
    await close();
    await setLineItemActive(db, a.treasurerId, sound.id, false);

    const next = await openReconciliation(db, a.treasurerId, NEXT_MEETING);
    const template = await distribution();
    expect(template.saved).toBe(false);
    expect(template.fromPrevious).toBe(true);
    expect(shown(template.lines)).toEqual([
      { lineItemId: items['Diezmo de diezmos'], concept: '', ministryId: null, parts: [{ accountId: a.cashId, amount: 0n }] },
      { lineItemId: items['Nómina'], concept: 'Pastor Samuel Ortiz', ministryId: administrationId, parts: [{ accountId: a.cashId, amount: pesos(1_800_000) }] },
      { lineItemId: items['Nómina'], concept: 'Tesorera Lucía Vargas', ministryId: administrationId, parts: [{ accountId: a.nequiId, amount: pesos(400_000) }] },
      { lineItemId: items['Gabinete infantil'], concept: '', ministryId: null, parts: [{ accountId: a.cashId, amount: 0n }] },
    ]);

    await expect(save([], meeting.id)).rejects.toThrow('La conciliación ya está cerrada: no se reabre.');
    const frozen = asApp({ churchId: a.churchId }, (client) => client.query(`UPDATE distribution_parts SET amount = 1`));
    await expect(frozen).rejects.toThrow(/closed/);
    const gone = asApp({ churchId: a.churchId }, (client) => client.query(`DELETE FROM distribution_lines`));
    await expect(gone).rejects.toThrow(/closed/);
    expect(next.id).not.toBe(meeting.id);
  });

  it('saves the copy of the last one when the ministry of a line and of its line item were deactivated (issue 271)', async () => {
    const praise = await createMinistry(db, a.treasurerId, { name: 'Alabanzas' });
    const sound = await createLineItem(db, a.treasurerId, { name: 'Sonido', ministryId: praise.id });
    await save([line(sound.id, [[a.cashId, '20.000']], { concept: 'Cables' })]);
    await close();
    await setMinistryActive(db, a.treasurerId, praise.id, false);
    const next = await openReconciliation(db, a.treasurerId, NEXT_MEETING);

    await save(asTyped((await distribution()).lines), next.id);

    const saved = await distribution();
    expect(saved.saved).toBe(true);
    expect(saved.lines.find((copy) => copy.lineItemId === sound.id)?.ministryId).toBe(administrationId);
  });

  it('brings a line divided between accounts with the same parts (issue 166)', async () => {
    const parts: [string, string][] = [
      [a.cashId, '1.800.000'],
      [a.nequiId, '1.200.000'],
    ];
    await save([line(items['Nómina'], parts, { concept: 'Pastor Samuel Ortiz' })]);
    await close();
    await openReconciliation(db, a.treasurerId, NEXT_MEETING);

    expect(shown((await distribution()).lines)).toEqual([
      { lineItemId: items['Diezmo de diezmos'], concept: '', ministryId: null, parts: [{ accountId: a.cashId, amount: 0n }] },
      {
        lineItemId: items['Nómina'],
        concept: 'Pastor Samuel Ortiz',
        ministryId: administrationId,
        parts: [
          { accountId: a.cashId, amount: pesos(1_800_000) },
          { accountId: a.nequiId, amount: pesos(1_200_000) },
        ],
      },
    ]);
  });

  it('refuses with a clear error a line of another reconciliation', async () => {
    const kept = line(items['Arriendo'], [[a.cashId, '1.200.000']], { concept: 'Arriendo' });
    await save([kept]);
    await close();
    const next = await openReconciliation(db, a.treasurerId, NEXT_MEETING);

    await expect(save([{ ...kept, concept: 'Otro' }], next.id)).rejects.toThrow(
      'Una línea del reparto es de otra conciliación: recargue la página y vuelva a intentarlo.',
    );
  });

  it('skips a closed reconciliation whose distribution was never saved', async () => {
    await save([line(items['Arriendo'], [[a.cashId, '1.200.000']], { concept: 'Arriendo' })]);
    await close();
    await openReconciliation(db, a.treasurerId, NEXT_MEETING);
    const second = (await getReconciliations(db, a.treasurerId)).open!.id;
    await close(second);
    await openReconciliation(db, a.treasurerId, new Date('2027-01-16T20:00:00Z'));

    expect(shown((await distribution()).lines)).toEqual([
      { lineItemId: items['Diezmo de diezmos'], concept: '', ministryId: null, parts: [{ accountId: a.cashId, amount: 0n }] },
      { lineItemId: items['Arriendo'], concept: 'Arriendo', ministryId: administrationId, parts: [{ accountId: a.cashId, amount: pesos(1_200_000) }] },
    ]);
  });
});

describe('the reconciliation of the opening balances', () => {
  it('has no distribution', async () => {
    const fresh = await makeChurch(db, 'Iglesia C');
    const opening = await openOpeningBalances(db, fresh.treasurerId, MEETING);

    expect((await getReconciliations(db, fresh.treasurerId)).open!.distribution).toBeNull();
    await expect(saveDistribution(db, fresh.treasurerId, { reconciliationId: opening.id, lines: [] })).rejects.toThrow(
      'La conciliación de los saldos iniciales no tiene reparto.',
    );
  });
});
