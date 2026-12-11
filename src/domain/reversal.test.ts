import { describe, expect, it } from 'vitest';
import type { Fund } from './funds';
import { accountBalances, fundBalances, ledger, planDelete, planEdit, planReversal, reversedTitle, type Entry } from './ledger';
import { pendingEntries } from './reconciliation';

const fund = (id: string, name: string, extra: Partial<Fund> = {}): Fund => ({ id, name, kind: 'REGULAR', active: true, restricted: false, ...extra });
const funds = [fund('of', 'General', { kind: 'GENERAL' }), fund('pt', 'Protemplo')];

let sequence = 0;
const entry = (over: Partial<Entry> = {}): Entry => ({
  id: `e${(sequence += 1)}`,
  type: 'INCOME',
  date: '2026-12-04',
  concept: 'Ofrenda del jueves',
  amount: 100_000_00n,
  fundId: 'of',
  incomeClass: 'OFFERING',
  accountId: 'efectivo',
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date(Date.UTC(2026, 11, 4, 12, sequence)),
  reconciliationId: 'r1',
  ...over,
});

const expense = (over: Partial<Entry> = {}) =>
  entry({ type: 'EXPENSE', incomeClass: null, concept: 'Compra de sillas', ministryId: 'm1', lineItemId: 'li1', relatedParty: true, accountId: 'nequi-pastor', ...over });

const WHY = { reason: 'Se registró dos veces.', date: '2026-12-12' };

/** The reversal as it is saved: pending, with its own id and instant. */
function reverse(original: Entry, others: readonly Entry[] = []): Entry {
  const planned = planReversal([original, ...others], original, WHY);
  if (!planned.ok) throw new Error(planned.errors.join(' '));
  return { ...planned.entry, id: `r-${original.id}`, recordedAt: new Date('2026-12-12T23:00:00Z') };
}

describe('planReversal', () => {
  it('plans the inverse movement of a reconciled one: same money, pointing to it, with the reason, and pending', () => {
    const original = expense();
    expect(planReversal([original], original, { reason: '  Se registró   dos veces. ', date: '2026-12-12' })).toEqual({
      ok: true,
      entry: {
        type: 'REVERSAL',
        date: '2026-12-12',
        concept: 'Anulación: Compra de sillas',
        amount: 100_000_00n,
        fundId: 'of',
        accountId: 'nequi-pastor',
        toAccountId: null,
        toFundId: null,
        memberId: null,
        ministryId: 'm1',
        lineItemId: 'li1',
        relatedParty: true,
        reversesId: original.id,
        reversedType: 'EXPENSE',
        reversalReason: 'Se registró dos veces.',
      },
    });
    expect(pendingEntries([original, reverse(original)]).map((one) => one.type)).toEqual(['REVERSAL']);
  });

  it('stays in the accounts of the entry it reverses, a transfer between accounts included', () => {
    const moved = entry({ type: 'ACCOUNT_TRANSFER', accountId: 'nequi-tesorero', toAccountId: 'nequi-pastor' });
    expect(planReversal([moved], moved, WHY)).toMatchObject({ ok: true, entry: { accountId: 'nequi-tesorero', toAccountId: 'nequi-pastor' } });
  });

  it('keeps the concept within its limit', () => {
    const planned = planReversal([], entry({ concept: 'x'.repeat(200) }), WHY);
    expect(planned.ok && planned.entry.concept.length).toBe(200);
  });

  it('needs a reason, of at most 500 characters', () => {
    const original = entry();
    expect(planReversal([original], original, { reason: '   ', date: '2026-12-12' })).toEqual({
      ok: false,
      errors: ['Escriba el motivo de la anulación.'],
    });
    expect(planReversal([original], original, { reason: 'x'.repeat(501), date: '2026-12-12' })).toEqual({
      ok: false,
      errors: ['El motivo debe tener como máximo 500 caracteres.'],
    });
  });

  it('refuses a pending one, which is edited or deleted', () => {
    const original = entry({ reconciliationId: null });
    expect(planReversal([original], original, WHY)).toEqual({
      ok: false,
      errors: ['El movimiento está pendiente: no se anula, se edita o se borra.'],
    });
  });

  it('refuses one already reversed, even while that reversal is pending', () => {
    const original = entry();
    expect(planReversal([original, reverse(original)], original, WHY)).toEqual({
      ok: false,
      errors: ['El movimiento ya está anulado.'],
    });
  });

  it('refuses to reverse a reversal', () => {
    const reversal = { ...reverse(entry()), reconciliationId: 'r2' };
    expect(planReversal([reversal], reversal, WHY)).toEqual({
      ok: false,
      errors: ['Una anulación no se anula: registre de nuevo el movimiento.'],
    });
  });

  it('does not edit a pending reversal, which is deleted and made again', () => {
    const reversal = reverse(entry());
    const input = { date: '2026-12-12', concept: 'Otra', amount: '1', fundId: 'of', accountId: 'efectivo', ministryId: '', lineItemId: '', relatedParty: false };
    expect(planEdit({ funds, accounts: [], members: [], ministries: [], lineItems: [] }, reversal, input)).toEqual({
      ok: false,
      errors: ['Una anulación no se edita: si hay un error, bórrela y anule de nuevo.'],
    });
    expect(planDelete(reversal)).toEqual({ ok: true });
  });
});

describe('reversedTitle: how a reversal names what it undoes (issue #212)', () => {
  const withTithes = [...funds, fund('di', 'Diezmos', { kind: 'TITHES' })];
  const members = [{ id: 'm1', name: 'Familia Ríos Prueba', type: 'FAMILY' as const, active: true }];
  const tithe = (over: Partial<Entry> = {}) => entry({ fundId: 'di', memberId: 'm1', concept: 'Diezmo', ...over });
  const anonymous = (over: Partial<Entry> = {}) => tithe({ memberId: null, anonymous: true, concept: 'Diezmo anónimo', ...over });
  /** The title read from the row of the book of the reversal of an entry. */
  const titleOf = (original: Entry) => reversedTitle(ledger(withTithes, [reverse(original)], { members }).rows[0]);

  it('names the member of a tithe', () => {
    expect(titleOf(tithe())).toBe('Diezmo · Familia Ríos Prueba');
    expect(titleOf(tithe({ concept: 'Diezmo de la prima' }))).toBe('Diezmo de la prima · Familia Ríos Prueba');
  });

  it('says «Anónimo» of an anonymous tithe, without saying it twice', () => {
    expect(titleOf(anonymous())).toBe('Diezmo · Anónimo');
    expect(titleOf(anonymous({ concept: 'Sobre sin nombre' }))).toBe('Sobre sin nombre · Anónimo');
  });

  it('only says the concept of anything else', () => {
    expect(titleOf(expense())).toBe('Compra de sillas');
    expect(titleOf(entry())).toBe('Ofrenda del jueves');
  });
});

describe('the book with a reversal', () => {
  it('leaves every fund and account as if the original did not exist, transfers included', () => {
    const originals = [
      entry(),
      expense({ amount: 30_000_00n }),
      entry({ type: 'FUND_TRANSFER', toFundId: 'pt', amount: 20_000_00n }),
      entry({ type: 'ACCOUNT_TRANSFER', accountId: 'nequi-tesorero', toAccountId: 'nequi-pastor', amount: 5_000_00n }),
    ];
    const all = [...originals, ...originals.map((original) => reverse(original))];
    expect([...fundBalances(all).values()].every((balance) => balance === 0n)).toBe(true);
    expect([...accountBalances(all).values()].every((balance) => balance === 0n)).toBe(true);
    const book = ledger(funds, all);
    expect(book.total).toBe(0n);
    expect(book.relatedParty.total).toBe(0n);
  });

  it('keeps the original, marked as reversed, and shows the inverse movement in the other column with its reason', () => {
    const original = entry();
    const book = ledger(funds, [original, reverse(original)]);
    expect(book.rows).toHaveLength(2);
    expect(book.rows[0]).toMatchObject({ id: original.id, income: 100_000_00n, reversed: true, reversible: false, reversal: null });
    expect(book.rows[1]).toMatchObject({
      concept: 'Anulación: Ofrenda del jueves',
      income: null,
      expense: 100_000_00n,
      balance: 0n,
      reconciled: false,
      reversible: false,
      reversal: { reason: 'Se registró dos veces.' },
    });
  });

  it('shows the reversal of an expense as money coming back and that of a transfer going the other way', () => {
    const spent = expense();
    const moved = entry({ type: 'FUND_TRANSFER', toFundId: 'pt' });
    const accounts = entry({ type: 'ACCOUNT_TRANSFER', toAccountId: 'nequi-pastor' });
    const [back, funded, between] = ledger(funds, [reverse(spent), reverse(moved), reverse(accounts)]).rows.sort((a, b) =>
      a.id.localeCompare(b.id),
    );
    expect(back).toMatchObject({ income: 100_000_00n, expense: null, transfer: null });
    expect(funded).toMatchObject({ income: null, expense: null, fundName: 'Protemplo', transfer: { toFundName: 'General', toAccountId: null } });
    expect(between).toMatchObject({ accountId: 'nequi-pastor', transfer: { toFundName: null, toAccountId: 'efectivo' } });
  });

  it('offers to reverse only a reconciled movement that is not reversed', () => {
    const [done, pending] = ledger(funds, [entry(), entry({ reconciliationId: null })]).rows;
    expect([done.reversible, pending.reversible]).toEqual([true, false]);
  });
});
