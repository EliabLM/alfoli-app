import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { appPool, ownerPool, resetDatabase } from '@/test/db';
import { auditLog, church, type Church } from '@/test/church';
import { createDb } from './db';
import * as treasury from './treasury';
import { NotAllowedError } from './treasury';

/**
 * The pastor only reads (spec #1, story 5). Every write of the treasury
 * service must refuse them, and a new export cannot slip in unclassified:
 * the test below fails until it is listed as a read or as a write.
 */
const db = createDb(process.env.DATABASE_URL_APP!);

afterAll(async () => {
  await Promise.all([db.$disconnect(), ownerPool.end(), appPool.end()]);
});

let a: Church;

beforeEach(async () => {
  await resetDatabase();
  a = await church(db, 'Iglesia A');
});

const ID = '00000000-0000-4000-8000-000000000001';

/** Each write called as the pastor; the arguments do not matter, the role is checked first. */
const WRITES: Record<string, (userId: string) => Promise<unknown>> = {
  createFund: (u) => treasury.createFund(db, u, { name: 'Otro' }),
  renameFund: (u) => treasury.renameFund(db, u, ID, 'Otro'),
  setFundActive: (u) => treasury.setFundActive(db, u, ID, false),
  setFundRestricted: (u) => treasury.setFundRestricted(db, u, ID, true),
  deleteFund: (u) => treasury.deleteFund(db, u, ID),
  createMinistry: (u) => treasury.createMinistry(db, u, { name: 'Otro' }),
  renameMinistry: (u) => treasury.renameMinistry(db, u, ID, 'Otro'),
  setMinistryActive: (u) => treasury.setMinistryActive(db, u, ID, false),
  deleteMinistry: (u) => treasury.deleteMinistry(db, u, ID),
  createLineItem: (u) => treasury.createLineItem(db, u, { name: 'Otro' }),
  updateLineItem: (u) => treasury.updateLineItem(db, u, ID, { name: 'Otro' }),
  setLineItemActive: (u) => treasury.setLineItemActive(db, u, ID, false),
  deleteLineItem: (u) => treasury.deleteLineItem(db, u, ID),
  createMoneyAccount: (u) => treasury.createMoneyAccount(db, u, { name: 'Otra' }),
  renameMoneyAccount: (u) => treasury.renameMoneyAccount(db, u, ID, 'Otra'),
  setMoneyAccountActive: (u) => treasury.setMoneyAccountActive(db, u, ID, false),
  createMember: (u) => treasury.createMember(db, u, { name: 'Otro', type: 'PERSON' }),
  updateMember: (u) => treasury.updateMember(db, u, ID, { name: 'Otro', type: 'PERSON' }),
  setMemberActive: (u) => treasury.setMemberActive(db, u, ID, false),
  recordIncome: (u) => treasury.recordIncome(db, u, {} as never),
  recordExpense: (u) => treasury.recordExpense(db, u, {} as never),
  recordAccountTransfer: (u) => treasury.recordAccountTransfer(db, u, {} as never),
  editEntry: (u) => treasury.editEntry(db, u, ID, {} as never),
  deleteEntry: (u) => treasury.deleteEntry(db, u, ID),
  reverseEntry: (u) => treasury.reverseEntry(db, u, ID, { reason: 'x' }),
  openReconciliation: (u) => treasury.openReconciliation(db, u),
  openOpeningBalances: (u) => treasury.openOpeningBalances(db, u),
  saveOpeningBalances: (u) => treasury.saveOpeningBalances(db, u, { reconciliationId: ID, date: '2027-01-03', balances: [] }),
  closeReconciliation: (u) => treasury.closeReconciliation(db, u, { reconciliationId: ID, attendeeIds: [] }),
  recordEnvelope: (u) => treasury.recordEnvelope(db, u, { reconciliationId: ID, memberId: ID, amount: '1.000' }),
  recordCountTransfer: (u) =>
    treasury.recordCountTransfer(db, u, { reconciliationId: ID, kind: 'OFFERING', memberId: '', concept: '', amount: '1.000', accountId: ID }),
  recordLooseCash: (u) => treasury.recordLooseCash(db, u, { reconciliationId: ID, amount: '1.000', concept: '' }),
  correctLooseCash: (u) => treasury.correctLooseCash(db, u, { reconciliationId: ID, entryId: ID, amount: '1.000', concept: '' }),
  deleteLooseCash: (u) => treasury.deleteLooseCash(db, u, { reconciliationId: ID, entryId: ID }),
  noteCountedCash: (u) => treasury.noteCountedCash(db, u, { reconciliationId: ID, amount: '1.000' }),
  noteRealMoney: (u) => treasury.noteRealMoney(db, u, { reconciliationId: ID, accountId: ID, amount: '1.000', note: '' }),
  adjustTitheTransfer: (u) => treasury.adjustTitheTransfer(db, u, { reconciliationId: ID, amount: '1.000' }),
  invitePastor: (u) => treasury.invitePastor(db, u, { email: 'otro@ejemplo.test' }),
  resendInvitation: (u) => treasury.resendInvitation(db, u, ID),
  recordOutflow: (u) => treasury.recordOutflow(db, u, ID, { date: '2026-12-07', concept: 'Pago', amount: '1.000' }),
  editOutflow: (u) => treasury.editOutflow(db, u, ID, { date: '2026-12-07', concept: 'Pago', amount: '1.000' }),
  deleteOutflow: (u) => treasury.deleteOutflow(db, u, ID),
  saveDistribution: (u) => treasury.saveDistribution(db, u, { reconciliationId: ID, lines: [] }),
};

/** What reads, and what is not a service operation of a user (helpers, errors, the public link). */
const NOT_WRITES = new Set([
  'asTreasurer',
  'inChurchOf',
  'orThrow',
  'orNameTaken',
  'orTaken',
  'NotAllowedError',
  'TreasuryError',
  // Helpers that need the transaction of a context already checked.
  'entrySnapshot',
  'saveEntry',
  'removeEntry',
  'lockReconciliation',
  'loadReconciliations',
  'loadEntries',
  'loadEntryCatalogs',
  'loadFunds',
  'loadMembers',
  'listFunds',
  'listMinistries',
  'listLineItems',
  'listMembers',
  'listMemberSummaries',
  'listTeam',
  'getLedger',
  'listMoneyAccounts',
  'getAccountCatalog',
  'getEntry',
  'getEntryRow',
  'getReconciliations',
  'getMinutes',
  'getHome',
  'listAuditLog',
  'getAuditEntry',
  'getFundLedger',
  'getFundsOverview',
  'loadOutflows',
  'loadDistribution',
  'countDistributionLines',
  'loadOpenings',
  'loadReconciliationNames',
  'addFundLineItem',
  'setFundLineItemsActive',
  'saveFundChange',
  'lockFund',
  'fundSnapshot',
  'loadClosedLines',
  'distributionToClose',
  // The invited person has no user yet: they present the token of the link.
  'findInvitation',
  'acceptInvitation',
]);

describe('the pastor only reads', () => {
  it('has every export of the treasury service classified as a read or as a write', () => {
    const exported = Object.keys(treasury).filter((name) => typeof (treasury as Record<string, unknown>)[name] === 'function');

    const unclassified = exported.filter((name) => !(name in WRITES) && !NOT_WRITES.has(name));

    expect(unclassified).toEqual([]);
  });

  it.each(Object.keys(WRITES))('%s refuses the pastor and leaves no trace', async (name) => {
    const entriesBefore = (await ownerPool.query('SELECT count(*)::int AS n FROM entries')).rows[0].n;

    await expect(WRITES[name](a.pastorId)).rejects.toBeInstanceOf(NotAllowedError);

    expect((await ownerPool.query('SELECT count(*)::int AS n FROM entries')).rows[0].n).toBe(entriesBefore);
    expect(await auditLog(a.churchId)).toEqual([]);
  });

  it('lets the pastor read what the treasurer reads', async () => {
    const [funds, members, ledger, team, audit] = await Promise.all([
      treasury.listFunds(db, a.pastorId),
      treasury.listMembers(db, a.pastorId),
      treasury.getLedger(db, a.pastorId),
      treasury.listTeam(db, a.pastorId),
      treasury.listAuditLog(db, a.pastorId),
    ]);

    expect(funds).toEqual(await treasury.listFunds(db, a.treasurerId));
    expect(members).toEqual(await treasury.listMembers(db, a.treasurerId));
    expect(ledger).toEqual(await treasury.getLedger(db, a.treasurerId));
    expect(team.people).toHaveLength(2);
    expect(audit).toEqual(await treasury.listAuditLog(db, a.treasurerId));
  });
});
