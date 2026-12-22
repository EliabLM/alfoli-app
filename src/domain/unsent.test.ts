import { describe, expect, it } from 'vitest';
import type { MoneyAccount } from './accounts';
import type { Fund } from './funds';
import { home, type HomeInput } from './home';
import { ledger, type Entry, type LedgerRow } from './ledger';
import type { Member } from './members';
import { OPENING_TITLE, proposedTitle, type Reconciliation } from './reconciliation';
import { ledgerCopyPart, savedLedgerPage } from './saved-copy';
import { titheTotals } from './tithe-of-tithes';
import { overdrawnAccounts } from './warnings';
import { bookWithUnsent, homeWithUnsent, planUnsent, unsentEntries, type Unsent } from './unsent';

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

const income = (submissionId: string, minute: number, input: Partial<Unsent['input']>): Unsent => ({
  kind: 'INCOME',
  submissionId,
  deviceAt: new Date(Date.UTC(2026, 11, 20, 14, minute)),
  appVersion: 'build-1',
  input: { date: '2026-12-20', concept: '', amount: '', fundId: general.id, accountId: 'a-ef', ...input },
});

const unsent: Unsent[] = [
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
    const offline = savedLedgerPage(bookWithUnsent(copyOf(entries), sent, catalogs), accounts, { size: 4 });

    expect(offline.entryCount).toBe(entries.length + sent.length);
    expect(offline.pendingCount).toBe(entries.filter((entry) => !entry.reconciliationId).length + sent.length);
    expect(offline.page.rows.map(({ id }) => id)).toEqual([entries[6].id, sent[2].id, sent[1].id, sent[0].id]);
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
    const overdrawn = [...entries, saved({ type: 'EXPENSE', incomeClass: null, concept: 'Sonido', amount: 1_000_000n, accountId: 'a-ne', date: '2026-12-21' })];
    const before = copyOf(overdrawn);
    expect(before.overdrawnAccounts).toEqual(['a-ne']);

    const offline = bookWithUnsent(before, sent, catalogs);

    expect(offline.overdrawnAccounts).toEqual(serverBook([...overdrawn, ...sent]).overdrawnAccounts);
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
