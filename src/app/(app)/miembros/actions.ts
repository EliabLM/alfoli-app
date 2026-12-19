'use server';

import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import {
  TreasuryError,
  createMember,
  listMemberSummaries,
  setMemberActive,
  setMemberClaim,
  updateMember,
  type MemberSummary,
} from '@/server/treasury';
import type { FormState } from '../form-state';
import { runTreasuryAction } from '../run-treasury-action';
import type { PagesRequest } from '../use-pages';
import type { MemberBook } from './items';
import { loadMembers } from './load-members';

const run = (operation: (userId: string) => Promise<unknown>) =>
  runTreasuryAction('/miembros', operation, { revalidate: false });

export async function createMemberAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) =>
    createMember(getDb(), userId, { name: String(form.get('name') ?? ''), type: String(form.get('type') ?? '') }),
  );
}

export async function updateMemberAction(_state: FormState, form: FormData): Promise<FormState> {
  const claim = form.get('claimShown') ? { claim: form.get('claim') === 'on' } : {};
  return run((userId) =>
    updateMember(getDb(), userId, String(form.get('memberId')), {
      name: String(form.get('name') ?? ''),
      type: String(form.get('type') ?? ''),
      ...claim,
    }),
  );
}

export async function changeMemberAction(_state: FormState, form: FormData): Promise<FormState> {
  const id = String(form.get('memberId'));
  return run((userId) => {
    switch (form.get('operation')) {
      case 'activate':
        return setMemberActive(getDb(), userId, id, true);
      case 'deactivate':
        return setMemberActive(getDb(), userId, id, false);
      case 'clear-claim':
        return setMemberClaim(getDb(), userId, id, false);
      default:
        throw new TreasuryError(['Operación desconocida.']);
    }
  });
}

export async function loadMembersAction(): Promise<MemberSummary[]> {
  const { user } = await requireAppAccess();
  return listMemberSummaries(getDb(), user.id);
}

export async function loadMembersPageAction(request: PagesRequest): Promise<MemberBook> {
  const { user } = await requireAppAccess();
  return loadMembers(user.id, request);
}
