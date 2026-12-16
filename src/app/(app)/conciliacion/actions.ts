'use server';

import type { DistributionLineInput } from '@/domain/distribution';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import {
  closeReconciliation,
  correctLooseCash,
  deleteLooseCash,
  deleteReconciliation,
  noteCountedCash,
  noteRealMoney,
  openOpeningBalances,
  openReconciliation,
  recordCountTransfer,
  recordEnvelope,
  recordLooseCash,
  renameReconciliation,
  saveDistribution,
  saveOpeningBalances,
} from '@/server/treasury';
import type { FormState } from '../form-state';
import { runTreasuryAction } from '../run-treasury-action';
import type { PagesRequest } from '../use-pages';
import type { ClosedBook } from './closed-items';
import { loadClosed } from './load-closed';
import { loadMeeting, type Meeting } from './load-meeting';

export async function openReconciliationAction(_state: FormState, form: FormData): Promise<FormState> {
  return runTreasuryAction('/conciliacion', (userId) => openReconciliation(getDb(), userId, new Date(), { title: text(form, 'title') }));
}

export async function openOpeningBalancesAction(): Promise<FormState> {
  return runTreasuryAction('/conciliacion', (userId) => openOpeningBalances(getDb(), userId));
}

export async function closeReconciliationAction(_state: FormState, form: FormData): Promise<FormState> {
  return runTreasuryAction('/conciliacion', (userId) =>
    closeReconciliation(getDb(), userId, {
      reconciliationId: String(form.get('reconciliationId') ?? ''),
      attendeeIds: form.getAll('attendeeIds').map(String),
    }),
  );
}

export async function deleteReconciliationAction(_state: FormState, form: FormData): Promise<FormState> {
  return runTreasuryAction('/conciliacion', (userId) => deleteReconciliation(getDb(), userId, { reconciliationId: text(form, 'reconciliationId') }));
}

const inPlace = (operation: (userId: string) => Promise<unknown>) =>
  runTreasuryAction('/conciliacion', operation, { revalidate: false });

const text = (form: FormData, name: string) => String(form.get(name) ?? '');

export async function recordEnvelopeAction(_state: FormState, form: FormData): Promise<FormState> {
  return inPlace((userId) =>
    recordEnvelope(getDb(), userId, {
      submissionId: text(form, 'submissionId'),
      reconciliationId: text(form, 'reconciliationId'),
      memberId: text(form, 'memberId'),
      anonymous: form.get('anonymous') === 'on',
      amount: text(form, 'amount'),
    }),
  );
}

export async function recordCountTransferAction(_state: FormState, form: FormData): Promise<FormState> {
  return inPlace((userId) =>
    recordCountTransfer(getDb(), userId, {
      submissionId: text(form, 'submissionId'),
      reconciliationId: text(form, 'reconciliationId'),
      kind: text(form, 'kind'),
      memberId: text(form, 'memberId'),
      anonymous: form.get('anonymous') === 'on',
      concept: text(form, 'concept'),
      amount: text(form, 'amount'),
      accountId: text(form, 'accountId'),
    }),
  );
}

export async function saveLooseCashAction(_state: FormState, form: FormData): Promise<FormState> {
  const input = { reconciliationId: text(form, 'reconciliationId'), amount: text(form, 'amount'), concept: text(form, 'concept') };
  const entryId = text(form, 'entryId');
  return inPlace((userId) =>
    entryId
      ? correctLooseCash(getDb(), userId, { ...input, entryId })
      : recordLooseCash(getDb(), userId, { ...input, submissionId: text(form, 'submissionId') }),
  );
}

export async function deleteLooseCashAction(_state: FormState, form: FormData): Promise<FormState> {
  return inPlace((userId) =>
    deleteLooseCash(getDb(), userId, { reconciliationId: text(form, 'reconciliationId'), entryId: text(form, 'entryId') }),
  );
}

export async function noteCountedCashAction(_state: FormState, form: FormData): Promise<FormState> {
  return inPlace((userId) =>
    noteCountedCash(getDb(), userId, { reconciliationId: text(form, 'reconciliationId'), amount: text(form, 'amount') }),
  );
}

export async function noteRealMoneyAction(_state: FormState, form: FormData): Promise<FormState> {
  return inPlace((userId) =>
    noteRealMoney(getDb(), userId, {
      reconciliationId: text(form, 'reconciliationId'),
      accountId: text(form, 'accountId'),
      amount: text(form, 'amount'),
      note: text(form, 'note'),
    }),
  );
}

export async function saveOpeningBalancesAction(_state: FormState, form: FormData): Promise<FormState> {
  const balances = [...form.keys()]
    .filter((name) => name.startsWith('balance:'))
    .map((name) => {
      const [, fundId = '', accountId = ''] = name.split(':');
      return { fundId, accountId, amount: text(form, name) };
    });
  return inPlace((userId) =>
    saveOpeningBalances(getDb(), userId, { reconciliationId: text(form, 'reconciliationId'), date: text(form, 'date'), balances }),
  );
}

export async function saveDistributionAction(input: { reconciliationId: string; lines: DistributionLineInput[] }): Promise<FormState> {
  const lines = (Array.isArray(input?.lines) ? input.lines : []).map((line) => ({
    id: String(line?.id ?? ''),
    lineItemId: String(line?.lineItemId ?? ''),
    concept: String(line?.concept ?? ''),
    ministryId: line?.ministryId ? String(line.ministryId) : null,
    parts: (Array.isArray(line?.parts) ? line.parts : []).map((part) => ({
      accountId: String(part?.accountId ?? ''),
      amount: String(part?.amount ?? ''),
    })),
  }));
  return inPlace((userId) => saveDistribution(getDb(), userId, { reconciliationId: String(input?.reconciliationId ?? ''), lines }));
}

export async function loadReconciliationAction(): Promise<Meeting> {
  const { user } = await requireAppAccess();
  return loadMeeting(user.id);
}

export async function loadClosedAction(request: PagesRequest): Promise<ClosedBook> {
  const { user } = await requireAppAccess();
  return loadClosed(user.id, request);
}

export async function renameReconciliationAction(_state: FormState, form: FormData): Promise<FormState> {
  return inPlace((userId) =>
    renameReconciliation(getDb(), userId, { reconciliationId: text(form, 'reconciliationId'), title: text(form, 'title') }),
  );
}
