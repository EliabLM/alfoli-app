import { randomUUID } from 'node:crypto';
import type { Db } from '@/server/db';
import { acceptPrivacyNotice } from '@/server/privacy';
import {
  closeReconciliation,
  createFund,
  createLineItem,
  createMember,
  createMinistry,
  invitePastor,
  listFunds,
  listLineItems,
  noteRealMoney,
  openReconciliation,
  recordAccountTransfer,
  recordExpense,
  recordIncome,
  recordOutflow,
  reverseEntry,
  saveDistribution,
} from '@/server/treasury';
import type { Church } from './church';
import { ownerPool } from './db';

export async function fillChurch(db: Db, church: Church, tag: string): Promise<void> {
  const userId = church.treasurerId;
  const funds = await listFunds(db, userId);
  const general = funds.find((fund) => fund.kind === 'GENERAL')!;
  const titheOfTithes = funds.find((fund) => fund.kind === 'TITHE_OF_TITHES')!;
  const member = await createMember(db, userId, { name: `Familia ${tag}`, type: 'FAMILY' });
  const ministry = await createMinistry(db, userId, { name: `Alabanza ${tag}` });
  const lineItem = await createLineItem(db, userId, { name: `Servicios ${tag}` });
  await createFund(db, userId, { name: `Protemplo ${tag}` });
  const tithe = await recordIncome(db, userId, {
    date: '2026-12-04',
    concept: '',
    amount: '1.000.000',
    fundId: general.id,
    incomeClass: 'TITHE',
    accountId: church.cashId,
    memberId: member.id,
    submissionId: randomUUID(),
  });
  await recordIncome(db, userId, {
    date: '2026-12-05',
    concept: `Ofrenda ${tag}`,
    amount: '500.000',
    fundId: general.id,
    incomeClass: 'OFFERING',
    accountId: church.nequiId,
  });
  await recordExpense(db, userId, {
    date: '2026-12-06',
    concept: `Recibo ${tag}`,
    amount: '40.000',
    fundId: general.id,
    accountId: church.nequiId,
    ministryId: ministry.id,
    lineItemId: lineItem.id,
    relatedParty: false,
  });
  await recordAccountTransfer(db, userId, {
    date: '2026-12-07',
    concept: 'Traslado entre cuentas',
    amount: '30.000',
    fundId: general.id,
    fromAccountId: church.cashId,
    toAccountId: church.nequiId,
  });
  await recordOutflow(db, userId, titheOfTithes.id, { date: '2026-12-08', concept: `Pasajes ${tag}`, amount: '60.000' });

  const first = await openReconciliation(db, userId, new Date('2026-12-09T20:00:00Z'));
  await noteRealMoney(db, userId, { reconciliationId: first.id, accountId: church.cashId, amount: '1.000.000', note: `Contado ${tag}` });
  await closeReconciliation(db, userId, { reconciliationId: first.id, attendeeIds: [userId, church.pastorId] });
  await reverseEntry(db, userId, tithe.id, { reason: `Duplicado ${tag}` }, new Date('2026-12-10T15:00:00Z'));

  const second = await openReconciliation(db, userId, new Date('2026-12-16T20:00:00Z'));
  const items = Object.fromEntries((await listLineItems(db, userId)).map((item) => [item.name, item.id]));
  await saveDistribution(db, userId, {
    reconciliationId: second.id,
    lines: [
      {
        id: randomUUID(),
        lineItemId: items['Otros gastos'],
        concept: `Ayuda ${tag}`,
        ministryId: null,
        parts: [{ accountId: church.cashId, amount: '100.000' }],
      },
    ],
  });
  await closeReconciliation(db, userId, { reconciliationId: second.id, attendeeIds: [userId] });

  await invitePastor(db, userId, { email: `invitado-${tag.toLowerCase()}@ejemplo.test` });
  await acceptPrivacyNotice(db, { churchId: church.churchId, userId });
  await ownerPool.query(`INSERT INTO feature_flags (key, enabled) VALUES ('first-steps', false) ON CONFLICT DO NOTHING`);
  const client = await ownerPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.church_id', $1, true)`, [church.churchId]);
    await client.query(`INSERT INTO church_feature_flags (id, church_id, key, enabled) VALUES ($1, $2, 'first-steps', true)`, [randomUUID(), church.churchId]);
    await client.query('COMMIT');
  } finally {
    client.release();
  }
}
