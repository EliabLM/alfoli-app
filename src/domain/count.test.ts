import { describe, expect, it } from 'vitest';
import { countSheet, looseCashEntries, planEnvelope, planLooseCash, planLooseCashCorrection } from './count';
import type { Fund } from './funds';
import type { Entry } from './ledger';
import type { Member } from './members';

const fund = (id: string, name: string, kind: Fund['kind']): Fund => ({ id, name, kind, active: true, restricted: false });
const tithes = fund('f-ti', 'Diezmos', 'TITHES');
const offerings = fund('f-of', 'Ofrendas', 'OFFERINGS');
const temple = fund('f-te', 'Protemplo', 'REGULAR');
const funds = [tithes, offerings, temple];

const rios: Member = { id: 'm-1', name: 'Familia Ríos Prueba', type: 'FAMILY', active: true };
const marta: Member = { id: 'm-2', name: 'Marta Inventada', type: 'PERSON', active: true };
const members = [rios, marta];

const meeting = { id: 'c-1', status: 'OPEN' as const, meetingDate: '2026-12-06', fortnight: '2026-11-30' };

let sequence = 0;
const entry = (extra: Partial<Entry> = {}): Entry => ({
  id: `e-${++sequence}`,
  type: 'INCOME',
  date: '2026-12-04',
  concept: 'Movimiento de prueba',
  amount: 1_000_000n,
  fundId: offerings.id,
  channel: 'CASH',
  toFundId: null,
  toChannel: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date(Date.UTC(2026, 11, 4, 15, 0, sequence)),
  reconciliationId: null,
  looseCashOfId: null,
  ...extra,
});

describe('planEnvelope (story 44)', () => {
  it('is a cash tithe of the member, dated the fortnight of the meeting', () => {
    const planned = planEnvelope(funds, members, meeting, { memberId: rios.id, amount: '120.000' });

    expect(planned).toMatchObject({
      ok: true,
      entry: {
        type: 'INCOME',
        fundId: tithes.id,
        channel: 'CASH',
        memberId: rios.id,
        amount: 12_000_000n,
        date: '2026-11-30',
        concept: 'Diezmo',
      },
    });
  });

  it('needs the member and the amount', () => {
    const planned = planEnvelope(funds, members, meeting, { memberId: '', amount: '' });

    expect(planned.ok).toBe(false);
    expect(!planned.ok && planned.errors.join(' ')).toContain('Falta el monto.');
    expect(!planned.ok && planned.errors.join(' ')).toContain('Elija el miembro o marque Anónimo.');
  });

  it('can be anonymous: a cash tithe without a member (spec 113, story 27)', () => {
    expect(planEnvelope(funds, members, meeting, { memberId: '', anonymous: true, amount: '50.000' })).toMatchObject({
      ok: true,
      entry: { fundId: tithes.id, channel: 'CASH', memberId: null, anonymous: true, concept: 'Diezmo anónimo' },
    });
  });

  it('is only counted inside an open reconciliation', () => {
    const input = { memberId: rios.id, amount: '120.000' };

    expect(planEnvelope(funds, members, null, input)).toEqual({ ok: false, errors: ['No hay una conciliación abierta.'] });
    expect(planEnvelope(funds, members, { ...meeting, status: 'CLOSED' }, input)).toEqual({
      ok: false,
      errors: ['La conciliación ya está cerrada: no se reabre.'],
    });
  });
});

describe('planLooseCash (spec 128, stories 10 to 13)', () => {
  it('is a cash offering without a member, dated the fortnight and marked as counted in the meeting', () => {
    const planned = planLooseCash(funds, meeting, { amount: '350.000', concept: '' });

    expect(planned).toMatchObject({
      ok: true,
      entry: {
        type: 'INCOME',
        fundId: offerings.id,
        channel: 'CASH',
        memberId: null,
        amount: 35_000_000n,
        date: '2026-11-30',
        concept: 'Ofrenda suelta',
        looseCashOfId: meeting.id,
      },
    });
  });

  it('keeps the concept of a special offering', () => {
    expect(planLooseCash(funds, meeting, { amount: '300.000', concept: '  Ofrenda   Ferretería de Prueba ' })).toMatchObject({
      ok: true,
      entry: { concept: 'Ofrenda Ferretería de Prueba', fundId: offerings.id, looseCashOfId: meeting.id },
    });
  });

  it('asks for an amount above zero, and an open meeting', () => {
    for (const amount of ['', '0']) {
      expect(planLooseCash(funds, meeting, { amount, concept: '' })).toEqual({ ok: false, errors: ['Escriba un monto mayor que cero.'] });
    }
    expect(planLooseCash(funds, null, { amount: '350.000', concept: '' })).toEqual({ ok: false, errors: ['No hay una conciliación abierta.'] });
  });
});

describe('looseCashEntries', () => {
  it('are the pending cash offerings counted in the meeting, the first one counted first', () => {
    const first = entry({ looseCashOfId: meeting.id });
    const second = entry({ looseCashOfId: meeting.id });

    expect(looseCashEntries(funds, [second, entry(), first], meeting.id)).toEqual([first, second]);
  });

  it('leaves out those of another meeting, the reconciled ones and those moved to another fund in the book', () => {
    const others = [
      entry({ looseCashOfId: 'c-0' }),
      entry({ looseCashOfId: meeting.id, fundId: temple.id }),
      entry({ looseCashOfId: meeting.id, reconciliationId: 'c-0' }),
    ];

    expect(looseCashEntries(funds, others, meeting.id)).toEqual([]);
  });
});

describe('planLooseCashCorrection (spec 128, story 15)', () => {
  const current = entry({ looseCashOfId: meeting.id, date: '2026-11-30', concept: 'Ofrenda suelta' });

  it('changes the amount and the concept, and nothing else', () => {
    expect(planLooseCashCorrection(funds, meeting, current, { amount: '80.000', concept: 'Ofrenda de prueba' })).toEqual({
      ok: true,
      entry: { ...current, amount: 8_000_000n, concept: 'Ofrenda de prueba' },
    });
  });

  it('goes back to "Ofrenda suelta" without a concept', () => {
    const special = { ...current, concept: 'Ofrenda de prueba' };

    expect(planLooseCashCorrection(funds, meeting, special, { amount: '10.000', concept: ' ' })).toMatchObject({
      ok: true,
      entry: { concept: 'Ofrenda suelta' },
    });
  });

  it('refuses what is not an offering counted in the meeting', () => {
    const input = { amount: '1.000', concept: '' };
    for (const other of [null, entry(), { ...current, looseCashOfId: 'c-0' }, { ...current, reconciliationId: 'c-0' }]) {
      expect(planLooseCashCorrection(funds, meeting, other, input)).toEqual({
        ok: false,
        errors: ['Esa ofrenda ya no está en el conteo.'],
      });
    }
    expect(planLooseCashCorrection(funds, meeting, current, { amount: '', concept: '' }).ok).toBe(false);
    expect(planLooseCashCorrection(funds, { ...meeting, status: 'CLOSED' }, current, input).ok).toBe(false);
  });
});

describe('countSheet', () => {
  const envelope = entry({ fundId: tithes.id, memberId: rios.id, amount: 12_000_000n });
  const second = entry({ fundId: tithes.id, memberId: marta.id, amount: 5_000_000n });
  const loose = entry({ looseCashOfId: meeting.id, amount: 35_000_000n });
  const special = entry({ looseCashOfId: meeting.id, amount: 5_000_000n });
  const offeringInBook = entry({ amount: 2_000_000n });
  const titheTransfer = entry({ fundId: tithes.id, memberId: marta.id, channel: 'TRANSFER', amount: 20_000_000n });
  const offeringTransfer = entry({ channel: 'TRANSFER', amount: 3_000_000n });
  const templeTransfer = entry({ fundId: temple.id, channel: 'TRANSFER', amount: 1_000_000n });
  const cashExpense = entry({ type: 'EXPENSE', ministryId: 'min', amount: 8_000_000n });
  const transferExpense = entry({ type: 'EXPENSE', ministryId: 'min', channel: 'TRANSFER', amount: 4_000_000n });
  const deposit = entry({ type: 'CHANNEL_TRANSFER', toChannel: 'TRANSFER', amount: 9_000_000n });
  const reconciled = entry({ fundId: tithes.id, memberId: rios.id, channel: 'TRANSFER', reconciliationId: 'c-0' });

  const sheet = countSheet(
    funds,
    members,
    [envelope, second, special, loose, offeringInBook, titheTransfer, offeringTransfer, templeTransfer, cashExpense, transferExpense, deposit, reconciled],
    meeting.id,
  );

  it('lists the envelopes, the last one first, with who gave each', () => {
    expect(sheet.envelopes.lines.map((line) => [line.id, line.memberName])).toEqual([
      [second.id, 'Marta Inventada'],
      [envelope.id, 'Familia Ríos Prueba'],
    ]);
    expect(sheet.envelopes.total).toBe(17_000_000n);
  });

  it('lists the cash offerings counted in the meeting with their total, never those recorded in the book', () => {
    expect(sheet.looseCash.lines.map((line) => line.id)).toEqual([loose.id, special.id]);
    expect(sheet.looseCash.total).toBe(40_000_000n);
    expect(sheet).not.toHaveProperty('otherCashOfferings');
  });

  it('adds up the pending incomes by transfer, never the expenses, the deposits or what is reconciled (story 46)', () => {
    expect(sheet.transfers.lines.map((line) => line.id).sort()).toEqual([titheTransfer.id, offeringTransfer.id, templeTransfer.id].sort());
    expect(sheet.transfers).toMatchObject({ total: 24_000_000n, tithes: 20_000_000n, offerings: 3_000_000n, others: 1_000_000n });
  });

  it('lists the pending expenses of both channels as the distribution (story 52)', () => {
    expect(sheet.expenses.lines.map((line) => line.id).sort()).toEqual([cashExpense.id, transferExpense.id].sort());
    expect(sheet.expenses.total).toBe(12_000_000n);
  });
});

describe('countSheet with an anonymous envelope', () => {
  it('counts it with the envelopes and tells it apart', () => {
    const anonymous = entry({ fundId: tithes.id, concept: 'Diezmo anónimo', anonymous: true, amount: 5_000_000n });

    const { envelopes } = countSheet(funds, members, [anonymous], meeting.id);

    expect(envelopes.total).toBe(5_000_000n);
    expect(envelopes.lines).toMatchObject([{ memberName: null, anonymous: true }]);
  });
});
