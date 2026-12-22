'use client';

import { useMemo } from 'react';
import { CloudOff } from 'lucide-react';
import type { MoneyAccount } from '@/domain/accounts';
import type { Fund } from '@/domain/funds';
import type { Member } from '@/domain/members';
import { planUnsent, type Unsent } from '@/domain/unsent';
import type { FormState } from '../form-state';
import { useAppVersion } from './offline-mode';
import { useUnsent } from './unsent';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export const NOT_KEPT = 'No se pudo guardar en este dispositivo. Intente de nuevo.';

const text = (form: FormData, name: string) => String(form.get(name) ?? '');

export function useRecordUnsent(funds: readonly Fund[], accounts: readonly MoneyAccount[], members: readonly Member[]): Action {
  const { record } = useUnsent();
  const appVersion = useAppVersion();
  const catalogs = useMemo(() => ({ funds, accounts, members }), [funds, accounts, members]);
  return async (_state, form) => {
    const item: Unsent = {
      kind: 'INCOME',
      submissionId: text(form, 'submissionId') || crypto.randomUUID(),
      deviceAt: new Date(),
      appVersion,
      input: {
        date: text(form, 'date'),
        concept: text(form, 'concept'),
        amount: text(form, 'amount'),
        fundId: text(form, 'fundId'),
        incomeClass: text(form, 'incomeClass'),
        accountId: text(form, 'accountId'),
        memberId: text(form, 'memberId'),
        anonymous: form.get('anonymous') === 'on',
      },
    };
    const planned = planUnsent(catalogs, item);
    if (!planned.ok) return { error: planned.errors.join(' '), done: 0 };
    try {
      await record(item, planned.entry);
    } catch {
      return { error: NOT_KEPT, done: 0 };
    }
    return { error: null, done: Date.now(), savedId: item.submissionId, unsent: true };
  };
}

export function ThisDevice() {
  return (
    <>
      <span className="md:hidden">celular</span>
      <span className="hidden md:inline">dispositivo</span>
    </>
  );
}

export function UnsentSaved() {
  return (
    <>
      Quedó sin enviar en este <ThisDevice />. Se envía solo al volver la red.
    </>
  );
}

export function KeptUnsentNote() {
  return (
    <p className="flex items-start gap-1.5 text-[13px] leading-5 text-warning">
      <CloudOff aria-hidden="true" className="mt-0.5 size-3.5 flex-none" />
      <span>
        Sin conexión: queda sin enviar en este <ThisDevice /> y se envía solo al volver la red.
      </span>
    </p>
  );
}
