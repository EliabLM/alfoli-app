'use server';

import type { DistributionLineInput } from '@/domain/distribution';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import {
  adjustTitheTransfer,
  closeReconciliation,
  correctLooseCash,
  deleteLooseCash,
  getReconciliations,
  noteCountedCash,
  noteRealMoney,
  openOpeningBalances,
  openReconciliation,
  recordCountTransfer,
  recordEnvelope,
  recordLooseCash,
  saveDistribution,
  saveOpeningBalances,
  type Reconciliations,
} from '@/server/treasury';
import type { FormState } from '../form-state';
import { runTreasuryAction } from '../run-treasury-action';

// runTreasuryAction checks the session and the privacy notice: the (app)
// layout does not cover a server action.

export async function openReconciliationAction(): Promise<FormState> {
  return runTreasuryAction('/conciliacion', (userId) => openReconciliation(getDb(), userId));
}

export async function openOpeningBalancesAction(): Promise<FormState> {
  return runTreasuryAction('/conciliacion', (userId) => openOpeningBalances(getDb(), userId));
}

/** The form carries the reconciliation in a hidden field; the service looks it up in the church of the user. */
export async function closeReconciliationAction(_state: FormState, form: FormData): Promise<FormState> {
  return runTreasuryAction('/conciliacion', (userId) =>
    closeReconciliation(getDb(), userId, {
      reconciliationId: String(form.get('reconciliationId') ?? ''),
      attendeeIds: form.getAll('attendeeIds').map(String),
    }),
  );
}

// The count, the real money, the transfer and the opening balances do not revalidate: the screen asks for the
// reconciliation again with loadReconciliationAction, as the book does (see
// ../libro/actions.ts).
const inPlace = (operation: (userId: string) => Promise<unknown>) =>
  runTreasuryAction('/conciliacion', operation, { revalidate: false });

const text = (form: FormData, name: string) => String(form.get(name) ?? '');

export async function recordEnvelopeAction(_state: FormState, form: FormData): Promise<FormState> {
  return inPlace((userId) =>
    recordEnvelope(getDb(), userId, {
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

/** A new cash offering of the count or, with `entryId`, the correction of one. */
export async function saveLooseCashAction(_state: FormState, form: FormData): Promise<FormState> {
  const input = { reconciliationId: text(form, 'reconciliationId'), amount: text(form, 'amount'), concept: text(form, 'concept') };
  const entryId = text(form, 'entryId');
  return inPlace((userId) =>
    entryId ? correctLooseCash(getDb(), userId, { ...input, entryId }) : recordLooseCash(getDb(), userId, input),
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

export async function adjustTitheTransferAction(_state: FormState, form: FormData): Promise<FormState> {
  return inPlace((userId) =>
    adjustTitheTransfer(getDb(), userId, { reconciliationId: text(form, 'reconciliationId'), amount: text(form, 'amount') }),
  );
}

/** One field per fund and account, named `balance:<fundId>:<accountId>`. */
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

/** The distribution as the treasurer leaves it: the screen saves it by itself after each change. */
export async function saveDistributionAction(input: { reconciliationId: string; lines: DistributionLineInput[] }): Promise<FormState> {
  // What reaches an action comes from the browser: only the fields of a line, as text.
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

/** The reconciliations of the church, for the screen to load them again after a change. */
export async function loadReconciliationAction(): Promise<Reconciliations> {
  const { user } = await requireAppAccess();
  return getReconciliations(getDb(), user.id);
}
