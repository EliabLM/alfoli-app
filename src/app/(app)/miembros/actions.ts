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

// Each one goes through runTreasuryAction: it checks the session and the
// privacy notice, which the (app) layout does not do for a server action.
// The page has a loading state (loading.tsx). A server refresh after a write
// (revalidatePath or router.refresh) went through its Suspense boundary and
// left the form stuck on "Guardando…" or the list stale, so the writes do not
// revalidate: the screen asks for the list again with loadMembersAction.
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

/** Buttons on a row; the pressed one sends `operation`. Members are never deleted. */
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

/** The members of the church with their tithes, for the screen to reload its list after a change. */
export async function loadMembersAction(): Promise<MemberSummary[]> {
  const { user } = await requireAppAccess();
  return listMemberSummaries(getDb(), user.id);
}
