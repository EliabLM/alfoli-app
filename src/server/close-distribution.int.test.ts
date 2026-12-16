import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { DistributionLineInput } from '@/domain/distribution';
import { entryInput } from '@/domain/ledger';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { addAccount, auditLog, church as makeChurch, type Church } from '@/test/church';
import { createDb } from './db';
import {
  closeReconciliation,
  createFund,
  createLineItem,
  createMinistry,
  deleteEntry,
  deleteFund,
  deleteLineItem,
  editEntry,
  getEntry,
  getFundLedger,
  getLedger,
  getMinutes,
  getReconciliations,
  listFunds,
  listLineItems,
  listMinistries,
  noteRealMoney,
  openReconciliation,
  recordExpense,
  recordIncome,
  reverseEntry,
  saveDistribution,
  setFundActive,
  setLineItemActive,
  updateLineItem,
} from './treasury';

const db = createDb(process.env.DATABASE_URL_APP!);
const PESO = 100n;
const pesos = (amount: number) => BigInt(amount) * PESO;

let a: Church;
let b: Church;
let pastorNequi: string;
let generalId: string;
let childrenId: string;
let praiseId: string;
let items: Record<string, string>;
let meeting: { id: string };

const MEETING = new Date('2026-12-16T20:00:00Z');
const NEXT_MEETING = new Date('2026-12-31T20:00:00Z');
const AFTER_NEXT = new Date('2027-01-16T20:00:00Z');

beforeEach(async () => {
  await resetDatabase();
  a = await makeChurch(db, 'Iglesia A');
  b = await makeChurch(db, 'Iglesia B');
  pastorNequi = await addAccount(a, 'Nequi del pastor');
  generalId = (await listFunds(db, a.treasurerId)).find((fund) => fund.kind === 'GENERAL')!.id;
  const administrationId = (await listMinistries(db, a.treasurerId)).find((ministry) => ministry.kind === 'ADMINISTRATION')!.id;
  praiseId = (await createMinistry(db, a.treasurerId, { name: 'Alabanza' })).id;
  childrenId = (await createFund(db, a.treasurerId, { name: 'Gabinete infantil' })).id;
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

const line = (lineItemId: string, parts: [string, string][], extra: Partial<DistributionLineInput> = {}): DistributionLineInput => ({
  id: randomUUID(),
  lineItemId,
  concept: '',
  ministryId: null,
  parts: parts.map(([accountId, amount]) => ({ accountId, amount })),
  ...extra,
});

const save = (lines: DistributionLineInput[], reconciliationId = meeting.id) =>
  saveDistribution(db, a.treasurerId, { reconciliationId, lines });

const close = (reconciliationId = meeting.id) => closeReconciliation(db, a.treasurerId, { reconciliationId, attendeeIds: [a.treasurerId] });

const theDistribution = () => [
  line(items['Diezmo de diezmos'], [[a.nequiId, '144.000']]),
  line(
    items['Nómina'],
    [
      [a.cashId, '1.800.000'],
      [a.nequiId, '1.200.000'],
    ],
    { concept: 'Pastor Samuel Ortiz', ministryId: praiseId },
  ),
  line(items['Nómina'], [[a.cashId, '']], { concept: 'Tesorera' }),
  line(items['Arriendo'], [[pastorNequi, '1.200.000']], { concept: 'Arriendo del templo' }),
  line(items['Gabinete infantil'], [[a.cashId, '150.000']]),
  line(items['Otros gastos'], [[a.cashId, '100.000']], { concept: 'Ayuda por calamidad' }),
];

async function fromTheClosing() {
  const { rows } = await getLedger(db, a.treasurerId);
  return rows
    .filter((row) => row.date === '2026-12-16')
    .map((row) => ({
      concept: row.concept,
      amount: row.amount,
      account: row.accountName,
      to: row.transfer?.toFundName ?? null,
      ministry: row.ministryName,
      lineItem: row.lineItemName,
      reconciled: row.reconciled,
    }));
}

describe('closing a reconciliation with its distribution', () => {
  it('records each part with money as an expense or a transfer between funds, dated the day of the meeting and reconciled', async () => {
    await save(theDistribution());
    await close();

    const rows = await fromTheClosing();
    const sorted = [...rows].sort((x, y) => `${x.concept}${x.account}`.localeCompare(`${y.concept}${y.account}`));
    expect(sorted).toEqual([
      { concept: 'Arriendo del templo', amount: pesos(1_200_000), account: 'Nequi del pastor', to: null, ministry: 'Administración', lineItem: 'Arriendo', reconciled: true },
      { concept: 'Ayuda por calamidad', amount: pesos(100_000), account: 'Efectivo', to: null, ministry: 'Administración', lineItem: 'Otros gastos', reconciled: true },
      { concept: 'Diezmo de diezmos', amount: pesos(144_000), account: 'Nequi del tesorero', to: 'Diezmo de diezmos', ministry: null, lineItem: null, reconciled: true },
      { concept: 'Gabinete infantil', amount: pesos(150_000), account: 'Efectivo', to: 'Gabinete infantil', ministry: null, lineItem: null, reconciled: true },
      { concept: 'Pastor Samuel Ortiz', amount: pesos(1_800_000), account: 'Efectivo', to: null, ministry: 'Alabanza', lineItem: 'Nómina', reconciled: true },
      { concept: 'Pastor Samuel Ortiz', amount: pesos(1_200_000), account: 'Nequi del tesorero', to: null, ministry: 'Alabanza', lineItem: 'Nómina', reconciled: true },
    ]);
    expect(rows.some((row) => row.concept === 'Tesorera')).toBe(false);
    expect((await getFundLedger(db, a.treasurerId, childrenId))!.rows.map(({ concept, in: came }) => [concept, came])).toEqual([
      ['Gabinete infantil · Quincena del 15-dic-2026', pesos(150_000)],
    ]);
  });

  it('records one entry per part of a divided line, each in its account, and none for a part in zero (issue 166)', async () => {
    await save([
      line(
        items['Arriendo'],
        [
          [a.cashId, '700.000'],
          [a.nequiId, ''],
          [pastorNequi, '500.000'],
        ],
        { concept: 'Arriendo del templo' },
      ),
    ]);
    await close();

    const rent = (await fromTheClosing()).filter((row) => row.concept === 'Arriendo del templo');
    expect(rent.map(({ amount, account }) => [account, amount]).sort()).toEqual([
      ['Efectivo', pesos(700_000)],
      ['Nequi del pastor', pesos(500_000)],
    ]);
  });

  it('moves the tithe of tithes once: by its line', async () => {
    await save(theDistribution());
    await close();

    const { closed } = await getReconciliations(db, a.treasurerId);
    const toTithes = (await fromTheClosing()).filter((row) => row.to === 'Diezmo de diezmos');
    expect(toTithes).toHaveLength(1);
    expect(closed[0].titheTransfer).toBe(pesos(144_000));
  });

  it('moves no tithe of tithes when its line is in zero', async () => {
    await save([line(items['Diezmo de diezmos'], [[a.cashId, '']]), line(items['Arriendo'], [[a.cashId, '100.000']])]);
    await close();

    expect((await fromTheClosing()).filter((row) => row.to === 'Diezmo de diezmos')).toEqual([]);
  });

  it('only reverses what the closing created: it is not edited nor deleted', async () => {
    await save([line(items['Arriendo'], [[pastorNequi, '1.200.000']], { concept: 'Arriendo del templo' })]);
    await close();
    const { rows } = await getLedger(db, a.treasurerId);
    const rent = rows.find((row) => row.concept === 'Arriendo del templo')!;
    const entry = (await getEntry(db, a.treasurerId, rent.id))!;

    expect(rent.reversible).toBe(true);
    await expect(deleteEntry(db, a.treasurerId, rent.id)).rejects.toThrow();
    await expect(editEntry(db, a.treasurerId, rent.id, { ...entryInput(entry), concept: 'Otro' })).rejects.toThrow();
    const reversal = await reverseEntry(db, a.treasurerId, rent.id, { reason: 'Se pagó dos veces' });
    expect(reversal).toMatchObject({ type: 'REVERSAL', reversesId: rent.id, reconciliationId: null, amount: pesos(1_200_000) });
  });

  it('keeps the template the treasurer never touched, and passes it to the book', async () => {
    await save(theDistribution());
    await close();
    const next = await openReconciliation(db, a.treasurerId, NEXT_MEETING);
    await income('500.000', a.cashId, 'TITHE');
    await close(next.id);

    const { rows } = await getLedger(db, a.treasurerId);
    const second = rows.filter((row) => row.date === '2026-12-31').map((row) => [row.concept, row.amount]);
    expect(second.sort()).toEqual(
      [
        ['Diezmo de diezmos', pesos(50_000)],
        ['Pastor Samuel Ortiz', pesos(1_800_000)],
        ['Pastor Samuel Ortiz', pesos(1_200_000)],
        ['Arriendo del templo', pesos(1_200_000)],
        ['Gabinete infantil', pesos(150_000)],
      ].sort(),
    );
    const log = await auditLog(a.churchId);
    expect(log.filter((one) => one.entityId === next.id && one.action === 'reconciliation.distributionLineAdded')).toHaveLength(5);
    const third = await openReconciliation(db, a.treasurerId, AFTER_NEXT);
    const distribution = (await getReconciliations(db, a.treasurerId)).open!.distribution!;
    expect(third.id).toBeDefined();
    expect(distribution).toMatchObject({ saved: false, fromPrevious: true });
    expect(distribution.lines).toHaveLength(5);
  });

  it('asks for the concept of a line of Otros gastos with money, and does not close', async () => {
    await save([line(items['Otros gastos'], [[a.cashId, '100.000']])]);

    await expect(close()).rejects.toThrow('Escriba el concepto de la línea de Otros gastos antes de cerrar: es obligatorio.');
    expect((await getReconciliations(db, a.treasurerId)).open?.id).toBe(meeting.id);
    expect(await fromTheClosing()).toEqual([]);
  });

  it('refuses a transfer to a fund deactivated after the line was saved, and does not close', async () => {
    await save([line(items['Gabinete infantil'], [[a.cashId, '150.000']])]);
    await setFundActive(db, a.treasurerId, childrenId, false);

    await expect(close()).rejects.toThrow(
      'La línea «Gabinete infantil» traslada al fondo «Gabinete infantil», que está desactivado: déjela en cero o quítela del reparto.',
    );
    expect((await getReconciliations(db, a.treasurerId)).open?.id).toBe(meeting.id);
  });

  it('leaves what is left in the fund General: it is the previous balance of the next meeting', async () => {
    await save(theDistribution());
    await close();

    const minutes = (await getMinutes(db, a.treasurerId, meeting.id))!;
    expect(minutes.sheet.distribution).toMatchObject({ available: pesos(7_237_500), distributed: pesos(4_594_000), left: pesos(2_643_500) });
    await openReconciliation(db, a.treasurerId, NEXT_MEETING);
    const { open } = await getReconciliations(db, a.treasurerId);
    expect((await getLedger(db, a.treasurerId)).titheTotals.previous.balance).toBe(pesos(2_643_500));
    expect(open!.summary.previous.balance).toBe(pesos(2_643_500));
  });
});

describe('the minutes of a reconciliation closed with its distribution', () => {
  it('compare the real money with the book before the distribution: what was counted squares', async () => {
    for (const [accountId, amount] of [
      [a.cashId, '3.200.000'],
      [a.nequiId, '2.637.500'],
      [pastorNequi, '1.400.000'],
    ]) {
      await noteRealMoney(db, a.treasurerId, { reconciliationId: meeting.id, accountId, amount, note: '' });
    }
    const before = (await getReconciliations(db, a.treasurerId)).open!.differences.map((one) => [one.name, one.expected, one.difference]);
    await save(theDistribution());
    await close();

    const minutes = (await getMinutes(db, a.treasurerId, meeting.id))!;
    expect(minutes.differences.map((one) => [one.name, one.expected, one.difference])).toEqual(before);
    expect(minutes.sheet.control!.accounts.every((one) => one.difference === 0n)).toBe(true);
  });

  it('show the distribution line by line and part by part, with what is left in each account', async () => {
    await save(theDistribution());
    await close();

    const { sheet } = (await getMinutes(db, a.treasurerId, meeting.id))!;
    const distribution = sheet.blocks.find((block) => block.kind === 'DISTRIBUTION')!;
    expect(distribution.rows.map((row) => [row.concept, row.lineItemName, row.accountName, row.amount, row.distributionLine?.part])).toEqual([
      ['Diezmo de diezmos', 'Diezmo de diezmos', 'Nequi del tesorero', pesos(144_000), 0],
      ['Pastor Samuel Ortiz', 'Nómina', 'Efectivo', pesos(1_800_000), 0],
      ['Pastor Samuel Ortiz', 'Nómina', 'Nequi del tesorero', pesos(1_200_000), 1],
      ['Arriendo del templo', 'Arriendo', 'Nequi del pastor', pesos(1_200_000), 0],
      ['Gabinete infantil', 'Gabinete infantil', 'Efectivo', pesos(150_000), 0],
      ['Ayuda por calamidad', 'Otros gastos', 'Efectivo', pesos(100_000), 0],
    ]);
    expect(sheet.summary).toMatchObject({ total: pesos(7_287_500), distributed: pesos(4_594_000), left: pesos(2_693_500) });
    expect(sheet.distribution!.accounts.map((one) => [one.name, one.available, one.distributed, one.left])).toEqual([
      ['Efectivo', pesos(3_200_000), pesos(2_050_000), pesos(1_150_000)],
      ['Nequi del tesorero', pesos(2_637_500), pesos(1_344_000), pesos(1_293_500)],
      ['Nequi del pastor', pesos(1_400_000), pesos(1_200_000), pesos(200_000)],
    ]);
    expect(await getMinutes(db, b.treasurerId, meeting.id)).toBeNull();
    expect(sheet.blocks.find((block) => block.kind === 'OTHER_EXPENSES')!.rows.map((row) => row.concept)).toEqual(['Bombillos']);
  });

  it('number only the parts with money: a divided line whose first part is in zero starts at its first row', async () => {
    await save([
      line(
        items['Nómina'],
        [
          [a.cashId, ''],
          [a.nequiId, '1.200.000'],
        ],
        { concept: 'Pastor Samuel Ortiz' },
      ),
    ]);
    await close();

    const { sheet } = (await getMinutes(db, a.treasurerId, meeting.id))!;
    const distribution = sheet.blocks.find((block) => block.kind === 'DISTRIBUTION')!;
    expect(distribution.rows.filter((row) => row.distributionLine).map((row) => [row.concept, row.accountName, row.distributionLine!.part])).toEqual([
      ['Pastor Samuel Ortiz', 'Nequi del tesorero', 0],
    ]);
  });

  it('take a line reversed later off what the next meeting distributed', async () => {
    await save([line(items['Arriendo'], [[pastorNequi, '1.200.000']], { concept: 'Arriendo del templo' })]);
    await close();
    const rent = (await getLedger(db, a.treasurerId)).rows.find((row) => row.concept === 'Arriendo del templo')!;
    await reverseEntry(db, a.treasurerId, rent.id, { reason: 'Se pagó dos veces' });
    const next = await openReconciliation(db, a.treasurerId, NEXT_MEETING);
    await save([], next.id);
    await close(next.id);

    const { sheet } = (await getMinutes(db, a.treasurerId, next.id))!;
    const reversals = sheet.blocks.find((block) => block.kind === 'REVERSALS')!;
    expect(reversals.rows.map((row) => row.reversesDistribution)).toEqual([true]);
    expect(sheet.summary).toMatchObject({ previous: pesos(6_037_500), distributed: -pesos(1_200_000), left: pesos(7_237_500) });
  });

  it('of a closing nobody touched the distribution of: the tithe of tithes is its only line with money', async () => {
    await close();

    const { sheet, titheTransfer } = (await getMinutes(db, a.treasurerId, meeting.id))!;
    expect(titheTransfer).toBe(pesos(325_000));
    expect(sheet.blocks.find((block) => block.kind === 'DISTRIBUTION')!.rows.map((row) => row.concept)).toEqual(['Diezmo de diezmos']);
    expect(sheet.summary).toMatchObject({ total: pesos(7_287_500), distributed: pesos(325_000), left: pesos(6_962_500) });
  });
});

describe('a transfer line item a closed distribution used', () => {
  it('keeps its type, and what was recorded stays as it was (issue 270)', async () => {
    await save([line(items['Gabinete infantil'], [[a.cashId, '150.000']])]);
    await close();
    const rows = (await getLedger(db, a.treasurerId)).rows;
    const minutes = await getMinutes(db, a.treasurerId, meeting.id);

    await expect(
      updateLineItem(db, a.treasurerId, items['Gabinete infantil'], { name: 'Gabinete infantil', type: 'PAYMENT' }),
    ).rejects.toMatchObject({ errors: ['El rubro «Gabinete infantil» ya tiene movimientos: su tipo no cambia.'] });

    expect((await listLineItems(db, a.treasurerId)).find((item) => item.id === items['Gabinete infantil'])).toMatchObject({
      type: 'TRANSFER',
      toFundId: childrenId,
    });
    expect((await getLedger(db, a.treasurerId)).rows).toEqual(rows);
    expect(await getMinutes(db, a.treasurerId, meeting.id)).toEqual(minutes);
  });

  it('is not deleted because it has movements, as a payment one (issue 270)', async () => {
    await save([line(items['Gabinete infantil'], [[a.cashId, '150.000']])]);
    await close();

    await expect(deleteLineItem(db, a.treasurerId, items['Gabinete infantil'])).rejects.toMatchObject({
      errors: ['El rubro «Gabinete infantil» tiene movimientos: no se puede borrar, solo desactivar.'],
    });
  });

  it('is renamed, pointed to another fund and deactivated as before (issue 270)', async () => {
    await save([line(items['Gabinete infantil'], [[a.cashId, '150.000']])]);
    await close();
    const other = await createFund(db, a.treasurerId, { name: 'Protemplo' });

    const edited = await updateLineItem(db, a.treasurerId, items['Gabinete infantil'], { name: 'Niños', toFundId: other.id });
    expect(edited).toMatchObject({ name: 'Niños', type: 'TRANSFER', toFundId: other.id });
    expect(await setLineItemActive(db, a.treasurerId, edited.id, false)).toMatchObject({ active: false });
  });

  it('changes its type while it has moved no money, even with a line in zero (issue 270)', async () => {
    await save([line(items['Gabinete infantil'], [[a.cashId, '']])]);
    await close();

    const edited = await updateLineItem(db, a.treasurerId, items['Gabinete infantil'], { name: 'Gabinete infantil', type: 'PAYMENT' });
    expect(edited).toMatchObject({ type: 'PAYMENT', toFundId: null });
  });
});

describe('a fund that received a transfer of the distribution', () => {
  it('is not deleted once no line item points to it, and nothing recorded changes (issue 273)', async () => {
    await save([line(items['Gabinete infantil'], [[a.cashId, '150.000']])]);
    await close();
    const other = await createFund(db, a.treasurerId, { name: 'Protemplo' });
    await updateLineItem(db, a.treasurerId, items['Gabinete infantil'], { name: 'Gabinete infantil', toFundId: other.id });
    const rows = (await getLedger(db, a.treasurerId)).rows;
    const minutes = await getMinutes(db, a.treasurerId, meeting.id);

    await expect(deleteFund(db, a.treasurerId, childrenId)).rejects.toMatchObject({
      errors: ['El fondo «Gabinete infantil» tiene movimientos: no se puede borrar, solo desactivar.'],
    });

    expect((await listFunds(db, a.treasurerId)).map((fund) => fund.id)).toContain(childrenId);
    expect((await getLedger(db, a.treasurerId)).rows).toEqual(rows);
    expect(await getMinutes(db, a.treasurerId, meeting.id)).toEqual(minutes);
  });
});
