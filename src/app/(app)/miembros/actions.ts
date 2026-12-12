'use server';

import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import {
  TreasuryError,
  createMember,
  listMemberSummaries,
  setMemberActive,
  updateMember,
  type MemberSummary,
} from '@/server/treasury';
import type { FormState } from '../form-state';
import { runTreasuryAction } from '../run-treasury-action';

const run = (operation: (userId: string) => Promise<unknown>) =>
  runTreasuryAction('/miembros', operation, { revalidate: false });

export async function createMemberAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) =>
    createMember(getDb(), userId, { name: String(form.get('name') ?? ''), type: String(form.get('type') ?? '') }),
  );
}

export async function updateMemberAction(_state: FormState, form: FormData): Promise<FormState> {
  return run((userId) =>
    updateMember(getDb(), userId, String(form.get('memberId')), {
      name: String(form.get('name') ?? ''),
      type: String(form.get('type') ?? ''),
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
      default:
        throw new TreasuryError(['Operación desconocida.']);
    }
  });
}

export async function loadMembersAction(): Promise<MemberSummary[]> {
  const { user } = await requireAppAccess();
  return listMemberSummaries(getDb(), user.id);
}
