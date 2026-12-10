import { describe, expect, it } from 'vitest';
import {
  countedCashCheck,
  countedCashMessage,
  countSheet,
  countTransferProblems,
  looseCashEntries,
  planCountedCash,
  planCountTransfer,
  planEnvelope,
  planLooseCash,
  planLooseCashCorrection,
  planLooseCashDeletion,
} from './count';
import type { MoneyAccount } from './accounts';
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

const accounts: MoneyAccount[] = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true },
  { id: 'a-nt', name: 'Nequi del tesorero', kind: 'REGULAR', active: true },
  { id: 'a-np', name: 'Nequi del pastor', kind: 'REGULAR', active: true },
];

const meeting = { id: 'c-1', status: 'OPEN' as const, meetingDate: '2026-12-06', fortnight: '2026-11-30' };

/** An entry in «Nequi del tesorero», or in the other digital account. */
const NEQUI = { accountId: 'a-nt', channel: 'TRANSFER' as const };
const PASTOR_NEQUI = { accountId: 'a-np', channel: 'TRANSFER' as const };

let sequence = 0;
const entry = (extra: Partial<Entry> = {}): Entry => ({
  id: `e-${++sequence}`,
  type: 'INCOME',
  date: '2026-12-04',
  concept: 'Movimiento de prueba',
  amount: 1_000_000n,
  fundId: offerings.id,
  accountId: 'a-ef',
  toAccountId: null,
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
    const planned = planEnvelope(funds, members, meeting, { memberId: rios.id, amount: '120.000' }, accounts);

    expect(planned).toMatchObject({
      ok: true,
      entry: {
        type: 'INCOME',
        fundId: tithes.id,
        accountId: 'a-ef',
        channel: 'CASH',
        memberId: rios.id,
        amount: 12_000_000n,
        date: '2026-11-30',
        concept: 'Diezmo',
      },
    });
  });

  it('needs the member and the amount', () => {
    const planned = planEnvelope(funds, members, meeting, { memberId: '', amount: '' }, accounts);

    expect(planned.ok).toBe(false);
    expect(!planned.ok && planned.errors.join(' ')).toContain('Falta el monto.');
    expect(!planned.ok && planned.errors.join(' ')).toContain('Elija el miembro o marque Anónimo.');
  });

  it('can be anonymous: a cash tithe without a member (spec 113, story 27)', () => {
    expect(planEnvelope(funds, members, meeting, { memberId: '', anonymous: true, amount: '50.000' }, accounts)).toMatchObject({
      ok: true,
      entry: { fundId: tithes.id, channel: 'CASH', memberId: null, anonymous: true, concept: 'Diezmo anónimo' },
    });
  });

  it('is only counted inside an open reconciliation', () => {
    const input = { memberId: rios.id, amount: '120.000' };

    expect(planEnvelope(funds, members, null, input, accounts)).toEqual({ ok: false, errors: ['No hay una conciliación abierta.'] });
    expect(planEnvelope(funds, members, { ...meeting, status: 'CLOSED' }, input, accounts)).toEqual({
      ok: false,
      errors: ['La conciliación ya está cerrada: no se reabre.'],
    });
  });
});

describe('planLooseCash (spec 128, stories 10 to 13)', () => {
  it('is a cash offering without a member, dated the fortnight and marked as counted in the meeting', () => {
    const planned = planLooseCash(funds, meeting, { amount: '350.000', concept: '' }, accounts);

    expect(planned).toMatchObject({
      ok: true,
      entry: {
        type: 'INCOME',
        fundId: offerings.id,
        accountId: 'a-ef',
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
    expect(planLooseCash(funds, meeting, { amount: '300.000', concept: '  Ofrenda   Ferretería de Prueba ' }, accounts)).toMatchObject({
      ok: true,
      entry: { concept: 'Ofrenda Ferretería de Prueba', fundId: offerings.id, looseCashOfId: meeting.id },
    });
  });

  it('asks for an amount above zero, and an open meeting', () => {
    for (const amount of ['', '0']) {
      expect(planLooseCash(funds, meeting, { amount, concept: '' }, accounts)).toEqual({ ok: false, errors: ['Escriba un monto mayor que cero.'] });
    }
    expect(planLooseCash(funds, null, { amount: '350.000', concept: '' }, accounts)).toEqual({ ok: false, errors: ['No hay una conciliación abierta.'] });
  });
});

describe('looseCashEntries', () => {
  it('are the pending cash offerings counted in the meeting, the first one counted first', () => {
    const first = entry({ looseCashOfId: meeting.id });
    const second = entry({ looseCashOfId: meeting.id });

    expect(looseCashEntries(funds, [second, entry(), first], meeting.id, accounts)).toEqual([first, second]);
  });

  it('leaves out those of another meeting, the reconciled ones and those moved to another fund in the book', () => {
    const others = [
      entry({ looseCashOfId: 'c-0' }),
      entry({ looseCashOfId: meeting.id, fundId: temple.id }),
      entry({ looseCashOfId: meeting.id, reconciliationId: 'c-0' }),
    ];

    expect(looseCashEntries(funds, others, meeting.id, accounts)).toEqual([]);
  });
});

describe('planLooseCashCorrection (spec 128, story 15)', () => {
  const current = entry({ looseCashOfId: meeting.id, date: '2026-11-30', concept: 'Ofrenda suelta' });

  it('changes the amount and the concept, and nothing else', () => {
    expect(planLooseCashCorrection(funds, meeting, current, { amount: '80.000', concept: 'Ofrenda de prueba' }, accounts)).toEqual({
      ok: true,
      entry: { ...current, amount: 8_000_000n, concept: 'Ofrenda de prueba' },
    });
  });

  it('goes back to "Ofrenda suelta" without a concept', () => {
    const special = { ...current, concept: 'Ofrenda de prueba' };

    expect(planLooseCashCorrection(funds, meeting, special, { amount: '10.000', concept: ' ' }, accounts)).toMatchObject({
      ok: true,
      entry: { concept: 'Ofrenda suelta' },
    });
  });

  it('refuses what is not an offering counted in the meeting', () => {
    const input = { amount: '1.000', concept: '' };
    for (const other of [null, entry(), { ...current, looseCashOfId: 'c-0' }, { ...current, reconciliationId: 'c-0' }]) {
      expect(planLooseCashCorrection(funds, meeting, other, input, accounts)).toEqual({
        ok: false,
        errors: ['Esa ofrenda ya no está en el conteo.'],
      });
    }
    expect(planLooseCashCorrection(funds, meeting, current, { amount: '', concept: '' }, accounts).ok).toBe(false);
    expect(planLooseCashCorrection(funds, { ...meeting, status: 'CLOSED' }, current, input, accounts).ok).toBe(false);
  });
});

describe('planCountTransfer (spec 128, stories 18 to 22)', () => {
  const tithe = { kind: 'TITHE', memberId: marta.id, concept: '', amount: '200.000', accountId: 'a-nt' };
  const offering = { kind: 'OFFERING', memberId: '', concept: '', amount: '95.000', accountId: 'a-nt' };

  it('is a tithe of the member by transfer, dated the fortnight and marked as recorded in the count', () => {
    expect(planCountTransfer(funds, members, meeting, tithe, accounts)).toMatchObject({
      ok: true,
      entry: {
        type: 'INCOME',
        fundId: tithes.id,
        accountId: 'a-nt',
        channel: 'TRANSFER',
        memberId: marta.id,
        amount: 20_000_000n,
        date: '2026-11-30',
        concept: 'Diezmo',
        countedTransferOfId: meeting.id,
      },
    });
  });

  it('goes to the account it came into, whichever digital one is chosen', () => {
    for (const given of [tithe, offering]) {
      expect(planCountTransfer(funds, members, meeting, { ...given, accountId: 'a-np' }, accounts)).toMatchObject({
        ok: true,
        entry: { accountId: 'a-np', channel: 'TRANSFER' },
      });
    }
  });

  it('asks for an active digital account of the church: never Efectivo, a deactivated one or one that is not there', () => {
    const [cash, treasurerNequi, pastorNequi] = accounts;
    const choose = { ok: false, errors: ['Elija la cuenta a la que llegó.'] };
    for (const accountId of ['', 'a-ef', 'a-of-another-church']) {
      expect(planCountTransfer(funds, members, meeting, { ...tithe, accountId }, accounts)).toEqual(choose);
    }
    expect(planCountTransfer(funds, members, meeting, tithe, [cash, { ...treasurerNequi, active: false }, pastorNequi])).toEqual(choose);
  });

  it('can be an anonymous tithe', () => {
    expect(planCountTransfer(funds, members, meeting, { ...tithe, memberId: '', anonymous: true }, accounts)).toMatchObject({
      ok: true,
      entry: { fundId: tithes.id, channel: 'TRANSFER', memberId: null, anonymous: true, concept: 'Diezmo anónimo' },
    });
  });

  it('can be an offering, "Ofrenda" without a concept as in the book, and carries nobody', () => {
    const planned = planCountTransfer(funds, members, meeting, { ...offering, memberId: marta.id, anonymous: true }, accounts);

    expect(planned).toMatchObject({
      ok: true,
      entry: { fundId: offerings.id, channel: 'TRANSFER', memberId: null, concept: 'Ofrenda', countedTransferOfId: meeting.id },
    });
    expect(planned.ok && planned.entry.anonymous).toBeFalsy();
    expect(planned.ok && planned.entry.looseCashOfId).toBeFalsy();
    expect(planCountTransfer(funds, members, meeting, { ...offering, concept: ' Ofrenda misionera ' }, accounts)).toMatchObject({
      ok: true,
      entry: { concept: 'Ofrenda misionera' },
    });
  });

  it('says what is missing, the member and the amount at once', () => {
    expect(planCountTransfer(funds, members, meeting, { ...tithe, memberId: '', amount: '0' }, accounts)).toEqual({
      ok: false,
      errors: ['Elija el miembro o marque Anónimo.', 'Escriba un monto mayor que cero.'],
    });
    expect(countTransferProblems({ ...tithe, memberId: '', amount: '', accountId: '' })).toEqual({
      member: 'Elija el miembro o marque Anónimo.',
      amount: 'Escriba un monto mayor que cero.',
      account: 'Elija la cuenta a la que llegó.',
    });
    expect(countTransferProblems({ ...offering, amount: '1.000' })).toEqual({});
  });

  it('refuses a kind that is neither tithe nor offering, and a member that is not of the church', () => {
    expect(planCountTransfer(funds, members, meeting, { ...offering, kind: 'OTHER' }, accounts)).toEqual({
      ok: false,
      errors: ['Elija Diezmo u Ofrenda.'],
    });
    expect(planCountTransfer(funds, members, meeting, { ...tithe, memberId: 'm-9' }, accounts)).toEqual({
      ok: false,
      errors: ['El miembro no existe.'],
    });
  });

  it('is only recorded inside an open reconciliation', () => {
    expect(planCountTransfer(funds, members, null, tithe, accounts)).toEqual({ ok: false, errors: ['No hay una conciliación abierta.'] });
    expect(planCountTransfer(funds, members, { ...meeting, status: 'CLOSED' }, tithe, accounts).ok).toBe(false);
  });
});

describe('countSheet: transfers of the count and of the book (spec 128, story 23)', () => {
  it('lists them together, the last one recorded first, each with its kind, its fund and where it came from', () => {
    const inBook = entry({ fundId: tithes.id, memberId: marta.id, ...NEQUI, amount: 20_000_000n });
    const inCount = entry({ ...PASTOR_NEQUI, countedTransferOfId: meeting.id, amount: 3_000_000n });
    const toTemple = entry({ fundId: temple.id, ...NEQUI, amount: 1_000_000n });

    const { transfers } = countSheet(funds, members, [inBook, inCount, toTemple], meeting.id, accounts);

    expect(transfers.lines).toMatchObject([
      { id: toTemple.id, kind: 'OTHER', fundName: 'Protemplo', fromCount: false, accountName: 'Nequi del tesorero' },
      { id: inCount.id, kind: 'OFFERING', fundName: 'Ofrendas', fromCount: true, accountName: 'Nequi del pastor' },
      { id: inBook.id, kind: 'TITHE', fundName: 'Diezmos', fromCount: false, memberName: 'Marta Inventada' },
    ]);
    expect(transfers).toMatchObject({ tithes: 20_000_000n, offerings: 3_000_000n, others: 1_000_000n });
  });

  it('adds up what arrived in each digital account, with a line for every active one', () => {
    const arrived = [entry({ ...NEQUI, amount: 2_000_000n }), entry({ ...NEQUI, amount: 3_000_000n })];

    expect(countSheet(funds, members, arrived, meeting.id, accounts).transfers.byAccount).toEqual([
      { accountId: 'a-nt', name: 'Nequi del tesorero', total: 5_000_000n },
      { accountId: 'a-np', name: 'Nequi del pastor', total: 0n },
    ]);
  });

  it('keeps the line of a deactivated account only while something arrived in it', () => {
    const [cash, treasurerNequi, pastorNequi] = accounts;
    const off = [cash, treasurerNequi, { ...pastorNequi, active: false }];

    expect(countSheet(funds, members, [], meeting.id, off).transfers.byAccount.map((line) => line.accountId)).toEqual(['a-nt']);
    expect(countSheet(funds, members, [entry(PASTOR_NEQUI)], meeting.id, off).transfers.byAccount.map((line) => line.accountId)).toEqual([
      'a-nt',
      'a-np',
    ]);
  });
});

describe('countSheet', () => {
  const envelope = entry({ fundId: tithes.id, memberId: rios.id, amount: 12_000_000n });
  const second = entry({ fundId: tithes.id, memberId: marta.id, amount: 5_000_000n });
  const loose = entry({ looseCashOfId: meeting.id, amount: 35_000_000n });
  const special = entry({ looseCashOfId: meeting.id, amount: 5_000_000n });
  const offeringInBook = entry({ amount: 2_000_000n });
  const titheTransfer = entry({ fundId: tithes.id, memberId: marta.id, ...NEQUI, amount: 20_000_000n });
  const offeringTransfer = entry({ ...PASTOR_NEQUI, amount: 3_000_000n });
  const templeTransfer = entry({ fundId: temple.id, ...NEQUI, amount: 1_000_000n });
  const cashExpense = entry({ type: 'EXPENSE', ministryId: 'min', amount: 8_000_000n });
  const transferExpense = entry({ type: 'EXPENSE', ministryId: 'min', ...NEQUI, amount: 4_000_000n });
  const deposit = entry({ type: 'CHANNEL_TRANSFER', toAccountId: 'a-nt', toChannel: 'TRANSFER', amount: 9_000_000n });
  const reconciled = entry({ fundId: tithes.id, memberId: rios.id, ...NEQUI, reconciliationId: 'c-0' });

  const sheet = countSheet(
    funds,
    members,
    [envelope, second, special, loose, offeringInBook, titheTransfer, offeringTransfer, templeTransfer, cashExpense, transferExpense, deposit, reconciled],
    meeting.id,
    accounts,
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

    const { envelopes } = countSheet(funds, members, [anonymous], meeting.id, accounts);

    expect(envelopes.total).toBe(5_000_000n);
    expect(envelopes.lines).toMatchObject([{ memberName: null, anonymous: true }]);
  });
});

describe('countedCashCheck (spec 128, stories 1 to 9)', () => {
  // $800.000 of envelopes, $786.000 of offerings of the count, $120.000 recorded in the book for the temple.
  const pending = [
    entry({ fundId: tithes.id, memberId: rios.id, amount: 80_000_000n }),
    entry({ concept: 'Ofrenda suelta', amount: 48_600_000n, looseCashOfId: meeting.id }),
    entry({ concept: 'Ofrenda Ferretería de Prueba', amount: 30_000_000n, looseCashOfId: meeting.id }),
    entry({ concept: 'Venta de empanadas', fundId: temple.id, amount: 12_000_000n }),
  ];
  const check = (counted: bigint | null, entries: Entry[] = pending) => countedCashCheck(funds, entries, meeting.id, counted, accounts);

  it('squares when the bills are what was recorded in cash, of any fund', () => {
    expect(check(170_600_000n)).toMatchObject({
      counted: 170_600_000n,
      envelopes: 80_000_000n,
      offerings: 78_600_000n,
      others: { total: 12_000_000n, names: ['Venta de empanadas · Protemplo'] },
      reversals: 0n,
      registered: 170_600_000n,
      status: 'SQUARE',
      difference: 0n,
    });
  });

  it('says how much is missing to record when more bills were counted', () => {
    expect(check(175_600_000n)).toMatchObject({ status: 'MISSING', difference: 5_000_000n });
  });

  it('says how much is extra when more was recorded than counted', () => {
    expect(check(168_600_000n)).toMatchObject({ status: 'EXTRA', difference: -2_000_000n });
  });

  it.each([null, 0n])('shows no difference with the counted cash at %s', (counted) => {
    expect(check(counted)).toMatchObject({ status: 'UNNOTED', difference: null, registered: 170_600_000n });
  });

  it('names the cash offerings recorded in the book among the other incomes', () => {
    const fromBook = entry({ concept: 'Ofrenda del culto', amount: 2_000_000n });

    expect(check(null, [...pending, fromBook])).toMatchObject({
      offerings: 78_600_000n,
      others: { total: 14_000_000n, names: ['Venta de empanadas · Protemplo', 'Ofrenda del culto · Ofrendas'] },
      registered: 172_600_000n,
    });
  });

  it('takes away the cash incomes reversed, and leaves out what is not a cash income', () => {
    const extra = [
      entry({ type: 'REVERSAL', reversedType: 'INCOME', amount: 1_000_000n }),
      entry({ type: 'REVERSAL', reversedType: 'INCOME', ...NEQUI, amount: 900_000n }),
      entry({ type: 'REVERSAL', reversedType: 'EXPENSE', amount: 800_000n }),
      entry(NEQUI),
      entry(PASTOR_NEQUI),
      entry({ type: 'EXPENSE' }),
      entry({ type: 'OPENING_BALANCE' }),
      entry({ type: 'CHANNEL_TRANSFER', toAccountId: 'a-nt', toChannel: 'TRANSFER' }),
    ];

    expect(check(170_600_000n, [...pending, ...extra])).toMatchObject({
      reversals: -1_000_000n,
      registered: 169_600_000n,
      status: 'MISSING',
      difference: 1_000_000n,
    });
  });

  it('compares only with the account Efectivo: what arrived in any digital account is left out', () => {
    const digital = [entry({ ...NEQUI, amount: 7_000_000n }), entry({ ...PASTOR_NEQUI, fundId: tithes.id, amount: 9_000_000n })];

    expect(check(170_600_000n, [...pending, ...digital])).toMatchObject({ registered: 170_600_000n, status: 'SQUARE' });
  });

  it.each([
    [null, 'Anote el efectivo contado'],
    [170_600_000n, 'Cuadra'],
    [175_600_000n, 'Faltan $50.000 por registrar'],
    [168_600_000n, 'Sobran $20.000'],
  ])('says it in words: %s', (counted, title) => {
    expect(countedCashMessage(check(counted)).title).toBe(title);
  });
});

describe('planCountedCash', () => {
  it('reads the total of bills in whole pesos', () => {
    expect(planCountedCash(meeting, '1.756.000')).toEqual({ ok: true, amount: 175_600_000n });
  });

  it.each(['', '0', '$ 0'])('asks for the total when it is %j', (typed) => {
    expect(planCountedCash(meeting, typed)).toEqual({ ok: false, errors: ['Escriba el total de billetes.'] });
  });

  it('rejects what is not an amount', () => {
    expect(planCountedCash(meeting, '12,5')).toMatchObject({ ok: false });
  });

  it('is not noted in a closed one, nor in the one of the opening balances', () => {
    expect(planCountedCash({ ...meeting, status: 'CLOSED' }, '1.000')).toMatchObject({ ok: false });
    expect(planCountedCash(null, '1.000')).toMatchObject({ ok: false });
    expect(planCountedCash({ ...meeting, opening: true }, '1.000')).toEqual({
      ok: false,
      errors: ['La conciliación de los saldos iniciales no tiene conteo.'],
    });
  });
});

describe('planLooseCashDeletion', () => {
  const gone = { ok: false, errors: ['Esa ofrenda ya no está en el conteo.'] };

  it('allows deleting a cash offering of the count', () => {
    const current = entry({ looseCashOfId: meeting.id });

    expect(planLooseCashDeletion(funds, meeting, current, accounts)).toEqual({ ok: true, entry: current });
  });

  it.each([
    ['an offering recorded in the book', {}],
    ['an envelope', { fundId: tithes.id, memberId: rios.id }],
    ['an expense', { type: 'EXPENSE' as const }],
    ['an offering of another meeting', { looseCashOfId: 'c-other' }],
    ['one moved to another account', { looseCashOfId: meeting.id, ...NEQUI }],
    ['one already reconciled', { looseCashOfId: meeting.id, reconciliationId: meeting.id }],
  ])('does not delete %s', (_name, extra) => {
    expect(planLooseCashDeletion(funds, meeting, entry(extra), accounts)).toEqual(gone);
  });

  it('does not delete in a closed one, nor what does not exist', () => {
    expect(planLooseCashDeletion(funds, { ...meeting, status: 'CLOSED' }, entry({ looseCashOfId: meeting.id }), accounts)).toMatchObject({
      ok: false,
    });
    expect(planLooseCashDeletion(funds, meeting, null, accounts)).toEqual(gone);
  });
});
