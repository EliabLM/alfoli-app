import { describe, expect, it } from 'vitest';
import type { MoneyAccount } from './accounts';
import type { Fund } from './funds';
import { home, type HomeInput } from './home';
import { fundLedger, type FundLedgerRow, type Outflow } from './fund-ledger';
import { ledger, type Entry, type LedgerRow } from './ledger';
import type { Member } from './members';
import { OPENING_TITLE, proposedTitle, type Reconciliation } from './reconciliation';
import { fundLedgerCopy, ledgerCopyPart, savedFundLedgerPage, savedLedgerPage } from './saved-copy';
import { titheTotals } from './tithe-of-tithes';
import { overdrawnAccounts } from './warnings';
import {
  bookWithUnsent,
  fundBookWithUnsent,
  homeWithUnsent,
  planUnsent,
  planUnsentOutflow,
  unsentEntries,
  unsentFigures,
  unsentOutflows,
  type Unsent,
  type UnsentAccountTransfer,
  type UnsentExpense,
  type UnsentIncome,
  type UnsentOutflow,
} from './unsent';

const general: Fund = { id: 'f-gn', name: 'General', kind: 'GENERAL', active: true, restricted: false };
const temple: Fund = { id: 'f-te', name: 'Protemplo', kind: 'REGULAR', active: true, restricted: false };
const funds = [general, temple];
const accounts: MoneyAccount[] = [
  { id: 'a-ef', name: 'Efectivo', kind: 'CASH', active: true },
  { id: 'a-ne', name: 'Nequi del tesorero', kind: 'REGULAR', active: true },
];
const members: Member[] = [
  { id: 'm-1', name: 'Familia Prueba Uno', type: 'FAMILY', active: true },
  { id: 'm-2', name: 'Hermana Inventada', type: 'PERSON', active: true },
];
const catalogs = { funds, accounts, members };

let sequence = 0;
const saved = (extra: Partial<Entry> = {}): Entry => ({
  id: `e-${String(++sequence).padStart(3, '0')}`,
  type: 'INCOME',
  date: '2026-12-15',
  concept: 'Ofrenda',
  amount: 10_000_000n,
  fundId: general.id,
  incomeClass: 'OFFERING',
  accountId: 'a-ef',
  toAccountId: null,
  toFundId: null,
  memberId: null,
  ministryId: null,
  lineItemId: null,
  relatedParty: false,
  recordedAt: new Date(Date.UTC(2026, 11, 15, 15, 0, sequence)),
  reconciliationId: null,
  ...extra,
});

const closed: Reconciliation = {
  id: 'r-1',
  status: 'CLOSED',
  title: proposedTitle('2026-11-30'),
  fortnight: '2026-11-30',
  meetingDate: '2026-12-06',
  openedAt: new Date('2026-12-06T20:00:00Z'),
  closedAt: new Date('2026-12-06T22:00:00Z'),
};
const opening: Reconciliation = { ...closed, id: 'r-0', title: OPENING_TITLE, opening: true, fortnight: '2026-10-31', meetingDate: '2026-11-03' };

const entries: Entry[] = [
  saved({ type: 'OPENING_BALANCE', concept: 'Saldo inicial', incomeClass: null, amount: 50_000_000n, date: '2026-11-01', reconciliationId: 'r-0' }),
  saved({ incomeClass: 'TITHE', concept: 'Diezmo', memberId: 'm-1', amount: 30_000_000n, date: '2026-12-01', reconciliationId: 'r-1' }),
  saved({ type: 'EXPENSE', incomeClass: null, concept: 'Pago de energía', amount: 8_000_000n, accountId: 'a-ne', date: '2026-12-02', reconciliationId: 'r-1' }),
  saved({ incomeClass: 'TITHE', concept: 'Diezmo', memberId: 'm-2', amount: 12_000_000n, date: '2026-12-13', accountId: 'a-ne' }),
  saved({ type: 'EXPENSE', incomeClass: null, concept: 'Refrigerio', amount: 9_000_000n, accountId: 'a-ne', date: '2026-12-14' }),
  saved({ date: '2026-12-20', amount: 4_000_000n }),
  saved({ date: '2026-12-21', concept: 'Ofrenda de la vigilia', amount: 6_000_000n }),
];

const income = (submissionId: string, minute: number, input: Partial<UnsentIncome['input']>): UnsentIncome => ({
  kind: 'INCOME',
  submissionId,
  deviceAt: new Date(Date.UTC(2026, 11, 20, 14, minute)),
  appVersion: 'build-1',
  input: { date: '2026-12-20', concept: '', amount: '', fundId: general.id, accountId: 'a-ef', ...input },
});

const unsent: UnsentIncome[] = [
  income('00000000-0000-4000-8000-000000000001', 40, { incomeClass: 'TITHE', memberId: 'm-1', amount: '120.000' }),
  income('00000000-0000-4000-8000-000000000002', 47, { incomeClass: 'OFFERING', concept: 'Ofrenda del culto', amount: '412.000' }),
  income('00000000-0000-4000-8000-000000000003', 52, { incomeClass: 'TITHE', anonymous: true, amount: '50.000', accountId: 'a-ne' }),
];

const sent = unsentEntries(catalogs, unsent);
const lastClosed = { title: closed.title, opening: false };

function serverBook(all: readonly Entry[]) {
  const book = ledger(funds, all, { accounts, members, fundId: general.id });
  return {
    book,
    overdrawnAccounts: overdrawnAccounts(funds, accounts, all),
    titheTotals: titheTotals(funds, all, lastClosed, accounts),
  };
}

function copyOf(all: readonly Entry[]) {
  const { book, overdrawnAccounts: overdrawn, titheTotals: totals } = serverBook(all);
  return { ...ledgerCopyPart(book, all, book.rows, 3), overdrawnAccounts: overdrawn, accounts, titheTotals: totals };
}

const withoutMark = (row: LedgerRow): LedgerRow => {
  const plain = { ...row };
  delete plain.unsent;
  return plain;
};

describe('the unsent work laid over the Copia guardada', () => {
  it('turns each unsent income into the entry the server would save, with the submission id and the device time', () => {
    expect(sent).toMatchObject([
      { id: unsent[0].submissionId, type: 'INCOME', incomeClass: 'TITHE', memberId: 'm-1', amount: 12_000_000n, concept: 'Diezmo', recordedAt: unsent[0].deviceAt },
      { id: unsent[1].submissionId, incomeClass: 'OFFERING', concept: 'Ofrenda del culto', amount: 41_200_000n },
      { id: unsent[2].submissionId, incomeClass: 'TITHE', anonymous: true, memberId: null, concept: 'Diezmo anónimo', accountId: 'a-ne' },
    ]);
  });

  it('refuses what the server would refuse, with the same reasons', () => {
    const inactive = { ...catalogs, members: [{ ...members[0], active: false }] };
    expect(planUnsent(inactive, unsent[0])).toEqual({ ok: false, errors: ['El miembro «Familia Prueba Uno» está inactivo: actívelo o elija otro.'] });
    expect(unsentEntries(inactive, unsent).map(({ id }) => id)).toEqual([unsent[1].submissionId, unsent[2].submissionId]);
  });

  it('gives every figure of the Libro the server gives with the same entries already saved', () => {
    const server = serverBook([...entries, ...sent]);
    const offline = bookWithUnsent(copyOf(entries), sent, catalogs);

    expect(offline.rows.map(withoutMark)).toEqual(server.book.rows);
    expect(offline.byAccount).toEqual(server.book.byAccount);
    expect(offline.total).toEqual(server.book.total);
    expect(offline.relatedParty).toEqual(server.book.relatedParty);
    expect(offline.titheTotals).toEqual(server.titheTotals);
    expect(offline.overdrawnAccounts).toEqual(server.overdrawnAccounts);
  });

  it('marks the unsent rows, and only them', () => {
    const offline = bookWithUnsent(copyOf(entries), sent, catalogs);

    expect(offline.rows.filter((row) => row.unsent).map(({ id }) => id)).toEqual(sent.map(({ id }) => id));
    expect(offline.rows.filter((row) => !row.unsent)).toHaveLength(entries.length);
  });

  it('pages and counts the unsent rows as pending rows, newest first', () => {
    const offline = savedLedgerPage(bookWithUnsent(copyOf(entries), sent, catalogs), accounts);

    expect(offline.entryCount).toBe(entries.length + sent.length);
    expect(offline.pendingCount).toBe(entries.filter((entry) => !entry.reconciliationId).length + sent.length);
    expect(offline.page.rows.slice(0, 4).map(({ id }) => id)).toEqual([entries[6].id, sent[2].id, sent[1].id, sent[0].id]);
  });

  it('keeps the balance of each row right when only part of the old rows is in the copy', () => {
    const all = [...entries, ...sent];
    const server = serverBook(all);
    const pendingOnly = copyOf(entries);
    const { book } = serverBook(entries);
    const partial = { ...pendingOnly, ...ledgerCopyPart(book, entries, [], 3) };

    const offline = bookWithUnsent(partial, sent, catalogs);

    const expected = server.book.rows.filter((row) => offline.rows.some(({ id }) => id === row.id));
    expect(offline.rows.map(withoutMark)).toEqual(expected);
  });

  it('takes an account off the overdrawn list when the unsent incomes cover it', () => {
    const before = copyOf(entries);
    expect(before.overdrawnAccounts).toEqual(['a-ne']);

    const offline = bookWithUnsent(before, sent, catalogs);

    expect(offline.overdrawnAccounts).toEqual(serverBook([...entries, ...sent]).overdrawnAccounts);
    expect(offline.overdrawnAccounts).toEqual([]);
  });

  it('gives the Saldos and Para la próxima reunión of the Inicio the server gives with the same entries already saved', () => {
    const input = (all: readonly Entry[]): HomeInput => ({
      today: '2026-12-20',
      funds,
      entries: all,
      reconciliations: [opening, closed],
      lastMinutes: null,
      recentMinutes: [],
      accounts,
      outflows: [],
      openings: [],
    });

    const server = home(input([...entries, ...sent]));
    const offline = homeWithUnsent(home(input(entries)), sent, accounts);

    expect(offline).toEqual(server);
  });

  it('gives a new church its first pending figures and takes away the first step', () => {
    const input = (all: readonly Entry[]): HomeInput => ({
      today: '2026-12-20',
      funds,
      entries: all,
      reconciliations: [],
      lastMinutes: null,
      recentMinutes: [],
      accounts,
      outflows: [],
      openings: [],
    });

    expect(homeWithUnsent(home(input([])), sent, accounts)).toEqual(home(input(sent)));
  });

  it('leaves the copy as it was when nothing is unsent', () => {
    const copy = copyOf(entries);
    expect(bookWithUnsent(copy, [], catalogs)).toEqual(copy);
  });
});

const ministries = [{ id: 'mi-1', name: 'Escuela dominical', active: true, protected: false }];
const lineItems = [{ id: 'li-1', name: 'Servicios', active: true, protected: false }];
const spending = { ...catalogs, ministries, lineItems };

const at = (minute: number) => new Date(Date.UTC(2026, 11, 20, 15, minute));
const base = (submissionId: string, minute: number) => ({ submissionId, deviceAt: at(minute), appVersion: 'build-1' });

const expense = (id: string, minute: number, input: Partial<UnsentExpense['input']>): UnsentExpense => ({
  kind: 'EXPENSE',
  ...base(id, minute),
  input: { date: '2026-12-20', concept: 'Refrigerio de la escuela', amount: '38.000', fundId: general.id, accountId: 'a-ef', memberId: '', incomeClass: '', ministryId: 'mi-1', lineItemId: 'li-1', relatedParty: false, ...input },
});

const accountTransfer = (id: string, minute: number, input: Partial<UnsentAccountTransfer['input']>): UnsentAccountTransfer => ({
  kind: 'ACCOUNT_TRANSFER',
  ...base(id, minute),
  input: { date: '2026-12-20', concept: '', amount: '200.000', fundId: general.id, fromAccountId: 'a-ef', toAccountId: 'a-ne', ...input },
});

const outflow = (id: string, minute: number, input: Partial<UnsentOutflow['input']>): UnsentOutflow => ({
  kind: 'OUTFLOW',
  ...base(id, minute),
  input: { fundId: temple.id, date: '2026-12-20', concept: 'Compra de pintura', amount: '90.000', ...input },
});

const spent: Unsent[] = [
  expense('00000000-0000-4000-8000-000000000011', 41, {}),
  expense('00000000-0000-4000-8000-000000000012', 43, { concept: 'Pago a un familiar', amount: '75.000', accountId: 'a-ne', relatedParty: true }),
  accountTransfer('00000000-0000-4000-8000-000000000013', 45, {}),
];

const movedEntries = unsentEntries(spending, spent);

describe('unsent expenses and account transfers', () => {
  it('turns each one into the entry the server would save, with the submission id and the device time', () => {
    expect(movedEntries).toMatchObject([
      { id: spent[0].submissionId, type: 'EXPENSE', amount: 3_800_000n, ministryId: 'mi-1', lineItemId: 'li-1', accountId: 'a-ef', recordedAt: spent[0].deviceAt },
      { id: spent[1].submissionId, type: 'EXPENSE', amount: 7_500_000n, relatedParty: true, accountId: 'a-ne' },
      { id: spent[2].submissionId, type: 'ACCOUNT_TRANSFER', amount: 20_000_000n, accountId: 'a-ef', toAccountId: 'a-ne', concept: 'Traslado entre cuentas' },
    ]);
  });

  it('refuses what the server would refuse, with the same reasons', () => {
    const inactive = { ...spending, ministries: [{ ...ministries[0], active: false }] };
    expect(planUnsent(inactive, spent[0] as UnsentExpense)).toEqual({ ok: false, errors: ['El ministerio «Escuela dominical» está inactivo: actívelo o elija otro.'] });
    expect(planUnsent(spending, accountTransfer('t', 1, { toAccountId: 'a-ef' }))).toEqual({
      ok: false,
      errors: ['La cuenta de origen y la de destino deben ser distintas.'],
    });
    expect(unsentEntries(inactive, spent).map(({ id }) => id)).toEqual([spent[2].submissionId]);
  });

  it('gives every figure of the Libro the server gives with the same entries already saved', () => {
    const server = serverBook([...entries, ...movedEntries]);
    const offline = bookWithUnsent(copyOf(entries), movedEntries, spending);

    expect(offline.rows.map(withoutMark)).toEqual(server.book.rows);
    expect(offline.byAccount).toEqual(server.book.byAccount);
    expect(offline.total).toEqual(server.book.total);
    expect(offline.relatedParty.rows.map(withoutMark)).toEqual(server.book.relatedParty.rows);
    expect(offline.relatedParty.total).toEqual(server.book.relatedParty.total);
    expect(offline.relatedParty.rows.every((row) => row.unsent)).toBe(true);
    expect(offline.titheTotals).toEqual(server.titheTotals);
    expect(offline.overdrawnAccounts).toEqual(server.overdrawnAccounts);
    expect(offline.rows.filter((row) => row.unsent).map(({ id }) => id)).toEqual(movedEntries.map(({ id }) => id));
  });

  it('gives the Saldos of the Inicio the server gives with the same entries already saved', () => {
    const input = (all: readonly Entry[]): HomeInput => ({
      today: '2026-12-20',
      funds,
      entries: all,
      reconciliations: [opening, closed],
      lastMinutes: null,
      recentMinutes: [],
      accounts,
      outflows: [],
      openings: [],
    });

    expect(homeWithUnsent(home(input(entries)), movedEntries, accounts)).toEqual(home(input([...entries, ...movedEntries])));
  });
});

const toTemple = saved({ type: 'FUND_TRANSFER', incomeClass: null, concept: 'Reparto', amount: 50_000_000n, toFundId: temple.id, date: '2026-12-06', reconciliationId: 'r-1', accountId: 'a-ef' });
const bookEntries = [...entries, toTemple];
const savedOutflow: Outflow = { id: 'o-001', fundId: temple.id, date: '2026-12-14', concept: 'Compra de cemento', amount: 12_000_000n, recordedAt: new Date(Date.UTC(2026, 11, 14, 16, 0)) };
const sentOutflows = [outflow('00000000-0000-4000-8000-000000000021', 50, {}), outflow('00000000-0000-4000-8000-000000000022', 55, { concept: 'Pago de instalación', amount: '600.000' })];
const planned = unsentOutflows(funds, sentOutflows);
const names = [{ id: 'r-1', title: closed.title, opening: false }];

const fundCopyOf = (all: readonly Entry[], outflows: readonly Outflow[]) =>
  fundLedgerCopy(fundLedger(temple, all, outflows, names, []), [...all, ...outflows], 3);

const withoutUnsent = (row: FundLedgerRow): FundLedgerRow => {
  const plain = { ...row };
  delete plain.unsent;
  return plain;
};

describe('unsent outflows of a set-aside fund', () => {
  it('turns each one into the outflow the server would save, with the submission id and the device time', () => {
    expect(planned).toEqual([
      { id: sentOutflows[0].submissionId, fundId: temple.id, date: '2026-12-20', concept: 'Compra de pintura', amount: 9_000_000n, recordedAt: sentOutflows[0].deviceAt },
      { id: sentOutflows[1].submissionId, fundId: temple.id, date: '2026-12-20', concept: 'Pago de instalación', amount: 60_000_000n, recordedAt: sentOutflows[1].deviceAt },
    ]);
  });

  it('refuses what the server would refuse, with the same reasons', () => {
    expect(planUnsentOutflow([general, temple], outflow('x', 1, { fundId: general.id }))).toEqual({
      ok: false,
      errors: ['El fondo General no tiene salidas: lo que sale de él es un gasto del libro.'],
    });
    expect(planUnsentOutflow([{ ...temple, active: false }], sentOutflows[0])).toEqual({
      ok: false,
      errors: ['El fondo «Protemplo» está desactivado: reactívelo para registrar salidas.'],
    });
    expect(unsentOutflows([{ ...temple, active: false }], sentOutflows)).toEqual([]);
  });

  it('gives every figure of the libro del fondo the server gives with the same movements already saved', () => {
    const server = fundLedger(temple, bookEntries, [savedOutflow, ...planned], names, []);
    const offline = fundBookWithUnsent(fundCopyOf(bookEntries, [savedOutflow]), planned);

    expect(offline.book.rows.map(withoutUnsent)).toEqual(server.rows);
    expect(offline.book.balance).toBe(server.balance);
    expect(offline.book.negative).toBe(server.negative);
    expect(offline.book.negative).toBe(true);
  });

  it('marks the unsent rows, and only them, and pages them newest first', () => {
    const offline = fundBookWithUnsent(fundCopyOf(bookEntries, [savedOutflow]), planned);
    const page = savedFundLedgerPage(offline);

    expect(offline.book.rows.filter((row) => row.unsent).map(({ id }) => id).sort()).toEqual(planned.map(({ id }) => id).sort());
    expect(page.movementCount).toBe(2 + planned.length);
    expect(page.page.rows.slice(0, 2).map(({ id }) => id)).toEqual([planned[1].id, planned[0].id]);
  });

  it('puts the unsent outflow in its place by date, between saved movements', () => {
    const early = unsentOutflows(funds, [outflow('00000000-0000-4000-8000-000000000023', 5, { date: '2026-12-10', amount: '10.000' })]);
    const server = fundLedger(temple, bookEntries, [savedOutflow, ...early], names, []);

    const offline = fundBookWithUnsent(fundCopyOf(bookEntries, [savedOutflow]), early);

    expect(offline.book.rows.map(withoutUnsent)).toEqual(server.rows);
  });

  it('takes the unsent outflows off the balance of the fund in the Saldos of the Inicio, as the server does', () => {
    const input = (all: readonly Entry[], outflows: readonly Outflow[]): HomeInput => ({
      today: '2026-12-20',
      funds,
      entries: all,
      reconciliations: [opening, closed],
      lastMinutes: null,
      recentMinutes: [],
      accounts,
      outflows,
      openings: [],
    });

    const offline = homeWithUnsent(home(input(bookEntries, [savedOutflow])), movedEntries, accounts, planned);

    expect(offline).toEqual(home(input([...bookEntries, ...movedEntries], [savedOutflow, ...planned])));
    expect(offline.balances.funds).toEqual([{ id: temple.id, name: temple.name, balance: 50_000_000n - 12_000_000n - 9_000_000n - 60_000_000n }]);
  });

  it('shows the outflows alone when there is nothing else unsent', () => {
    const input = (outflows: readonly Outflow[]): HomeInput => ({
      today: '2026-12-20',
      funds,
      entries: bookEntries,
      reconciliations: [opening, closed],
      lastMinutes: null,
      recentMinutes: [],
      accounts,
      outflows,
      openings: [],
    });

    expect(homeWithUnsent(home(input([savedOutflow])), [], accounts, planned)).toEqual(home(input([savedOutflow, ...planned])));
  });
});

describe('what the mark of Sin enviar adds up', () => {
  it('gives the incomes, the expenses and the net, and leaves the transfers out of them', () => {
    const figures = unsentFigures([...sent, ...movedEntries]);

    expect(figures.income).toBe(12_000_000n + 41_200_000n + 5_000_000n);
    expect(figures.expense).toBe(3_800_000n + 7_500_000n);
    expect(figures.net).toBe(figures.income - figures.expense);
    expect(figures.outflow).toBe(0n);
  });

  it('gives what each account takes in or gives out, with a transfer moving it from one to the other', () => {
    const { byAccount } = unsentFigures([...sent, ...movedEntries]);

    expect(byAccount.get('a-ef')).toBe(12_000_000n + 41_200_000n - 3_800_000n - 20_000_000n);
    expect(byAccount.get('a-ne')).toBe(5_000_000n - 7_500_000n + 20_000_000n);
  });

  it('adds the outflows of the funds apart from the net of the book', () => {
    const figures = unsentFigures([], planned);

    expect(figures.outflow).toBe(9_000_000n + 60_000_000n);
    expect(figures.net).toBe(0n);
  });
});
