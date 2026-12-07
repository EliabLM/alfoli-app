'use server';

import { getDb } from '@/server/db';
import { invitePastor, resendInvitation } from '@/server/treasury';
import type { FormState } from '../form-state';
import { runTreasuryAction } from '../run-treasury-action';

// Both go through runTreasuryAction: it checks the session and the privacy
// notice, and the service refuses anyone who is not the treasurer.
const linkOf = (token: string) => ({ link: `/invitacion/${token}` });

export async function invitePastorAction(_state: FormState, form: FormData): Promise<FormState> {
  return runTreasuryAction('/equipo', async (userId) =>
    linkOf((await invitePastor(getDb(), userId, { email: String(form.get('email') ?? '') })).token),
  );
}

export async function resendInvitationAction(_state: FormState, form: FormData): Promise<FormState> {
  return runTreasuryAction('/equipo', async (userId) =>
    linkOf((await resendInvitation(getDb(), userId, String(form.get('invitationId') ?? ''))).token),
  );
}
