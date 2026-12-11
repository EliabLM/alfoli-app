import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { auditLog, church, type Church } from '@/test/church';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { createDb } from './db';
import {
  createFund,
  createLineItem,
  createMinistry,
  deleteFund,
  deleteLineItem,
  deleteMinistry,
  editEntry,
  listAuditLog,
  listFunds,
  listLineItems,
  listMinistries,
  NotAllowedError,
  recordExpense,
  setFundActive,
  setLineItemActive,
  updateLineItem,
} from './treasury';

// Line items as the lines of the distribution (issue 163): a payment with its
// default ministry, or a transfer to a fund.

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

const fundOf = async (userId: string, kind: string) => (await listFunds(db, userId)).find((fund) => fund.kind === kind)!;
const administrationOf = async (userId: string) =>
  (await listMinistries(db, userId)).find((ministry) => ministry.kind === 'ADMINISTRATION')!;
const fixed = async (userId: string, kind: string) => (await listLineItems(db, userId)).find((item) => item.kind === kind)!;
const log = async (churchId: string) => (await auditLog(churchId)).filter((entry) => entry.entity === 'LineItem');

describe('the line items of a new church', () => {
  it('are the three fixed ones, in the order of the distribution', async () => {
    const administration = await administrationOf(a.treasurerId);
    const titheOfTithes = await fundOf(a.treasurerId, 'TITHE_OF_TITHES');
    const payment = { type: 'PAYMENT', ministryId: administration.id, toFundId: null, active: true, protected: true };

    expect(await listLineItems(db, a.treasurerId)).toEqual([
      expect.objectContaining({
        name: 'Diezmo de diezmos',
        kind: 'TITHE_OF_TITHES',
        type: 'TRANSFER',
        ministryId: null,
        toFundId: titheOfTithes.id,
        protected: true,
      }),
      expect.objectContaining({ name: 'Nómina', kind: 'PAYROLL', ...payment }),
      expect.objectContaining({ name: 'Otros gastos', kind: 'OTHER_EXPENSES', ...payment }),
    ]);
  });

  it('are told in the log of the onboarding', async () => {
    const { rows } = await listAuditLog(db, a.treasurerId);

    expect(rows.at(-1)!.changes).toContainEqual({ field: 'Rubros', before: null, after: 'Diezmo de diezmos, Nómina, Otros gastos' });
  });

  it('are renamed but never deactivated or deleted', async () => {
    for (const kind of ['TITHE_OF_TITHES', 'PAYROLL', 'OTHER_EXPENSES']) {
      const { id } = await fixed(a.treasurerId, kind);
      const renamed = await updateLineItem(db, a.treasurerId, id, { name: `Nuevo ${kind}` });
      expect(renamed).toMatchObject({ name: `Nuevo ${kind}`, kind });

      await expect(setLineItemActive(db, a.treasurerId, id, false)).rejects.toMatchObject({
        errors: [`El rubro Nuevo ${kind} no se puede desactivar.`],
      });
      await expect(deleteLineItem(db, a.treasurerId, id)).rejects.toMatchObject({ errors: [`El rubro Nuevo ${kind} no se puede borrar.`] });
    }
  });
});

describe('a line item of the treasurer', () => {
  it('is created as a payment with its default ministry, and logged', async () => {
    const ladies = await createMinistry(db, a.treasurerId, { name: 'Damas' });

    const item = await createLineItem(db, a.treasurerId, { name: 'Aseo', type: 'PAYMENT', ministryId: ladies.id });

    expect(item).toMatchObject({ type: 'PAYMENT', ministryId: ladies.id, toFundId: null, kind: 'REGULAR', protected: false });
    expect(await log(a.churchId)).toEqual([
      expect.objectContaining({
        action: 'lineItem.created',
        entityId: item.id,
        after: { name: 'Aseo', kind: 'REGULAR', type: 'PAYMENT', ministryId: ladies.id, toFundId: null, active: true },
      }),
    ]);
  });

  it('is created as a transfer to a fund, and edited into a payment', async () => {
    const temple = await createFund(db, a.treasurerId, { name: 'Protemplo' });
    const administration = await administrationOf(a.treasurerId);
    const item = await createLineItem(db, a.treasurerId, { name: 'Construcción', type: 'TRANSFER', toFundId: temple.id });
    expect(item).toMatchObject({ type: 'TRANSFER', toFundId: temple.id, ministryId: null });

    await updateLineItem(db, a.treasurerId, item.id, { name: 'Construcción', type: 'PAYMENT', ministryId: administration.id });

    expect((await listLineItems(db, a.treasurerId)).find((other) => other.id === item.id)).toMatchObject({
      type: 'PAYMENT',
      ministryId: administration.id,
      toFundId: null,
    });
    expect((await log(a.churchId)).at(-1)).toMatchObject({
      action: 'lineItem.updated',
      before: { type: 'TRANSFER', toFundId: temple.id, ministryId: null },
      after: { type: 'PAYMENT', toFundId: null, ministryId: administration.id },
    });
  });

  it('logs a change of name alone as a rename, and nothing when nothing changes', async () => {
    const item = await createLineItem(db, a.treasurerId, { name: 'Aseo' });

    await updateLineItem(db, a.treasurerId, item.id, { name: 'Aseo' });
    await updateLineItem(db, a.treasurerId, item.id, { name: 'Limpieza' });

    expect((await log(a.churchId)).map((entry) => entry.action)).toEqual(['lineItem.created', 'lineItem.renamed']);
  });

  it('does not transfer to the fund General nor to a deactivated fund', async () => {
    const general = await fundOf(a.treasurerId, 'GENERAL');
    const temple = await createFund(db, a.treasurerId, { name: 'Protemplo' });
    await setFundActive(db, a.treasurerId, temple.id, false);
    const logged = await log(a.churchId);

    await expect(createLineItem(db, a.treasurerId, { name: 'X', type: 'TRANSFER', toFundId: general.id })).rejects.toMatchObject({
      errors: ['El fondo General no puede ser el destino: de él sale la plata.'],
    });
    await expect(createLineItem(db, a.treasurerId, { name: 'X', type: 'TRANSFER', toFundId: temple.id })).rejects.toMatchObject({
      errors: ['El fondo «Protemplo» está desactivado: elija otro.'],
    });
    expect(await log(a.churchId)).toEqual(logged);
  });

  it('does not point to a fund or a ministry of another church', async () => {
    const theirs = await createFund(db, b.treasurerId, { name: 'Protemplo' });
    const theirMinistry = await createMinistry(db, b.treasurerId, { name: 'Damas' });

    await expect(createLineItem(db, a.treasurerId, { name: 'X', type: 'TRANSFER', toFundId: theirs.id })).rejects.toMatchObject({
      errors: ['El fondo no existe.'],
    });
    await expect(createLineItem(db, a.treasurerId, { name: 'X', ministryId: theirMinistry.id })).rejects.toMatchObject({
      errors: ['El ministerio no existe.'],
    });
  });

  it('is not edited by a pastor', async () => {
    const item = await createLineItem(db, a.treasurerId, { name: 'Aseo' });

    await expect(updateLineItem(db, a.pastorId, item.id, { name: 'Otro' })).rejects.toThrow(NotAllowedError);
  });
});

describe('a line item and the expenses', () => {
  const expenseOf = async (lineItemId: string) => ({
    date: '2026-12-06',
    concept: 'Inventado',
    amount: '45.000',
    fundId: (await fundOf(a.treasurerId, 'GENERAL')).id,
    accountId: a.cashId,
    ministryId: (await administrationOf(a.treasurerId)).id,
    lineItemId,
    relatedParty: false,
  });

  it('keeps its type once it has one', async () => {
    const temple = await createFund(db, a.treasurerId, { name: 'Protemplo' });
    const item = await createLineItem(db, a.treasurerId, { name: 'Aseo' });
    await recordExpense(db, a.treasurerId, await expenseOf(item.id));

    await expect(
      updateLineItem(db, a.treasurerId, item.id, { name: 'Aseo', type: 'TRANSFER', toFundId: temple.id }),
    ).rejects.toMatchObject({ errors: ['El rubro «Aseo» ya tiene movimientos: su tipo no cambia.'] });

    expect((await listLineItems(db, a.treasurerId)).find((other) => other.id === item.id)).toMatchObject({ type: 'PAYMENT' });
  });

  it('is of payment, when the expense is recorded and when it is edited', async () => {
    const titheOfTithes = await fixed(a.treasurerId, 'TITHE_OF_TITHES');
    const refusal = { errors: ['El rubro «Diezmo de diezmos» traslada a un fondo: en un gasto elija un rubro de pago.'] };

    await expect(recordExpense(db, a.treasurerId, await expenseOf(titheOfTithes.id))).rejects.toMatchObject(refusal);

    const expense = await recordExpense(db, a.treasurerId, await expenseOf(''));
    await expect(editEntry(db, a.treasurerId, expense.id, await expenseOf(titheOfTithes.id))).rejects.toMatchObject(refusal);
  });
});

describe('what a line item points to', () => {
  it('is not deleted: neither the fund of a transfer nor the ministry of a payment', async () => {
    const temple = await createFund(db, a.treasurerId, { name: 'Protemplo' });
    const ladies = await createMinistry(db, a.treasurerId, { name: 'Damas' });
    await createLineItem(db, a.treasurerId, { name: 'Construcción', type: 'TRANSFER', toFundId: temple.id });
    await createLineItem(db, a.treasurerId, { name: 'Flores', ministryId: ladies.id });

    await expect(deleteFund(db, a.treasurerId, temple.id)).rejects.toMatchObject({
      // «Protemplo» is the line item the fund was born with (issue 172).
      errors: ['El fondo «Protemplo» es el destino de «Construcción», «Protemplo»: no se puede borrar, solo desactivar.'],
    });
    await expect(deleteMinistry(db, a.treasurerId, ladies.id)).rejects.toMatchObject({
      errors: ['El ministerio «Damas» es el ministerio por defecto de «Flores»: no se puede borrar, solo desactivar.'],
    });
  });

  it('is deleted once no line item points to it', async () => {
    const temple = await createFund(db, a.treasurerId, { name: 'Protemplo' });
    const item = await createLineItem(db, a.treasurerId, { name: 'Construcción', type: 'TRANSFER', toFundId: temple.id });
    await deleteLineItem(db, a.treasurerId, item.id);
    await deleteLineItem(db, a.treasurerId, (await listLineItems(db, a.treasurerId)).find((other) => other.toFundId === temple.id)!.id);

    await deleteFund(db, a.treasurerId, temple.id);

    expect((await listFunds(db, a.treasurerId)).map((fund) => fund.name)).not.toContain('Protemplo');
  });
});
