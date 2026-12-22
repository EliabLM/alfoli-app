'use client';

import { useMemo } from 'react';
import { CloudOff } from 'lucide-react';
import type { MoneyAccount } from '@/domain/accounts';
import type { CatalogItem } from '@/domain/catalog';
import type { Fund } from '@/domain/funds';
import type { AccountTransferInput, ExpenseInput, IncomeInput } from '@/domain/ledger';
import type { Member } from '@/domain/members';
import { planUnsent, planUnsentOutflow, type UnsentEntryItem, type UnsentOutflow } from '@/domain/unsent';
import type { FormState } from '../form-state';
import { useAppVersion } from './offline-mode';
import { useUnsent } from './unsent';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export const NOT_KEPT = 'No se pudo guardar en este dispositivo. Intente de nuevo.';

const text = (form: FormData, name: string) => String(form.get(name) ?? '');

export type UnsentCatalogsOf = {
  funds: readonly Fund[];
  accounts: readonly MoneyAccount[];
  members?: readonly Member[];
  ministries?: readonly CatalogItem[];
  lineItems?: readonly CatalogItem[];
};

const common = (form: FormData) => ({ date: text(form, 'date'), concept: text(form, 'concept'), amount: text(form, 'amount'), fundId: text(form, 'fundId') });

export const incomeInput = (form: FormData): IncomeInput => ({
  ...common(form),
  incomeClass: text(form, 'incomeClass'),
  accountId: text(form, 'accountId'),
  memberId: text(form, 'memberId'),
  anonymous: form.get('anonymous') === 'on',
});

const incomeOf = (form: FormData, base: Base): UnsentEntryItem => ({ kind: 'INCOME', ...base, input: incomeInput(form) });

export const expenseInput = (form: FormData): ExpenseInput => ({
  ...common(form),
  incomeClass: '',
  accountId: text(form, 'accountId'),
  memberId: '',
  ministryId: text(form, 'ministryId'),
  lineItemId: text(form, 'lineItemId'),
  relatedParty: form.get('relatedParty') === 'on',
});

export const transferInput = (form: FormData): AccountTransferInput => ({
  ...common(form),
  fromAccountId: text(form, 'fromAccountId'),
  toAccountId: text(form, 'toAccountId'),
});

export const outflowInput = (form: FormData): UnsentOutflow['input'] => {
  const { date, concept, amount, fundId } = common(form);
  return { fundId, date, concept, amount };
};

const expenseOf = (form: FormData, base: Base): UnsentEntryItem => ({ kind: 'EXPENSE', ...base, input: expenseInput(form) });

const transferOf = (form: FormData, base: Base): UnsentEntryItem => ({ kind: 'ACCOUNT_TRANSFER', ...base, input: transferInput(form) });

type Base = { submissionId: string; deviceAt: Date; appVersion: string };

const baseOf = (appVersion: string, form: FormData): Base => ({ submissionId: text(form, 'submissionId') || crypto.randomUUID(), deviceAt: new Date(), appVersion });

export function useRecordUnsent(catalogs: UnsentCatalogsOf): { INCOME: Action; EXPENSE: Action; ACCOUNT_TRANSFER: Action } {
  const { record } = useUnsent();
  const appVersion = useAppVersion();
  const { funds, accounts, members = NONE, ministries = NONE, lineItems = NONE } = catalogs;
  const known = useMemo(() => ({ funds, accounts, members, ministries, lineItems }), [funds, accounts, members, ministries, lineItems]);
  return useMemo(() => {
    const keep =
      (make: (form: FormData, base: Base) => UnsentEntryItem): Action =>
      async (_state, form) => {
        const item = make(form, baseOf(appVersion, form));
        const planned = planUnsent(known, item);
        if (!planned.ok) return { error: planned.errors.join(' '), done: 0 };
        try {
          await record(item, planned.entry);
        } catch {
          return { error: NOT_KEPT, done: 0 };
        }
        return { error: null, done: Date.now(), savedId: item.submissionId, unsent: true };
      };
    return { INCOME: keep(incomeOf), EXPENSE: keep(expenseOf), ACCOUNT_TRANSFER: keep(transferOf) };
  }, [known, record, appVersion]);
}

export function useRecordUnsentOutflow(funds: readonly Fund[]): Action {
  const { recordOutflow } = useUnsent();
  const appVersion = useAppVersion();
  return useMemo<Action>(
    () => async (_state, form) => {
      const item: UnsentOutflow = { kind: 'OUTFLOW', ...baseOf(appVersion, form), input: outflowInput(form) };
      const planned = planUnsentOutflow(funds, item);
      if (!planned.ok) return { error: planned.errors.join(' '), done: 0 };
      try {
        await recordOutflow(item, planned.outflow);
      } catch {
        return { error: NOT_KEPT, done: 0 };
      }
      return { error: null, done: Date.now(), savedId: item.submissionId, unsent: true };
    },
    [funds, recordOutflow, appVersion],
  );
}

const NONE: readonly never[] = [];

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
