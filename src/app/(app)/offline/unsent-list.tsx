'use client';

import { useMemo, useState } from 'react';
import { CircleAlert, Pencil, Trash2 } from 'lucide-react';
import type { IncomeInput } from '@/domain/ledger';
import type { Member } from '@/domain/members';
import { formatPesos, parsePesos } from '@/domain/money';
import { clockLabel } from '@/domain/time';
import { unsentCounts } from '@/domain/unsent';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import type { FormState } from '../form-state';
import type { AccountOption } from '../libro/account-picker';
import { asFund, EntryForm, type FundOption } from '../libro/entry-form';
import { ThisDevice } from './record-unsent';
import { useUnsent } from './unsent';
import type { StoredUnsent } from './unsent-store';

export type UnsentCatalogs = {
  funds: FundOption[];
  accounts: AccountOption[];
  members: Member[];
  ministries?: { id: string; name: string }[];
  lineItems?: { id: string; name: string }[];
};

const CLASS_LABEL = { TITHE: 'Diezmo', OFFERING: 'Ofrenda' } as const;

const text = (form: FormData, name: string) => String(form.get(name) ?? '');

const nothing = async (): Promise<FormState> => ({ error: null, done: 0 });

export function unsentSummary(item: StoredUnsent, { accounts, members }: UnsentCatalogs) {
  const { input } = item;
  const member = members.find((candidate) => candidate.id === input.memberId);
  const parsed = parsePesos(input.amount);
  const kind = CLASS_LABEL[input.incomeClass as keyof typeof CLASS_LABEL] ?? 'Ingreso';
  return {
    who: member?.name ?? (input.anonymous ? 'Diezmo anónimo' : input.concept || kind),
    amount: `+${parsed.ok ? formatPesos(parsed.cents) : `$${input.amount}`}`,
    detail: [kind, accounts.find((account) => account.id === input.accountId)?.name, `registrado a las ${clockLabel(item.deviceAt)}`].filter(Boolean).join(' · '),
  };
}

export function DiscardUnsentSheet({
  item,
  catalogs,
  onClose,
  onDiscard,
}: {
  item: StoredUnsent | null;
  catalogs: UnsentCatalogs;
  onClose: () => void;
  onDiscard: (item: StoredUnsent) => void;
}) {
  const summary = item && unsentSummary(item, catalogs);
  return (
    <Sheet open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="top-auto rounded-t-2xl md:top-0 md:rounded-none">
        <SheetHeader>
          <SheetTitle>¿Descartar el registro?</SheetTitle>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4 pb-5 md:px-6">
          {summary && (
            <p className="rounded-xl bg-secondary px-3.5 py-3 text-[15px]">
              <b>{summary.who}</b> · {summary.detail.split(' · ')[0]} · {summary.amount}
            </p>
          )}
          <SheetDescription className="not-sr-only text-[15px]">No llegó al libro. Si lo descarta, no se podrá recuperar.</SheetDescription>
          <div className="flex flex-col gap-2.5">
            <Button variant="destructive" size="lg" onClick={() => item && onDiscard(item)}>
              Descartar
            </Button>
            <Button variant="outline" size="lg" onClick={onClose}>
              Cancelar
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function CorrectUnsentSheet({
  item,
  catalogs,
  title = 'Corregir y reenviar',
  submit = 'Reenviar',
  onClose,
}: {
  item: StoredUnsent | null;
  catalogs: UnsentCatalogs;
  title?: string;
  submit?: string;
  onClose: () => void;
}) {
  const { correct } = useUnsent();
  const { funds, accounts, members } = catalogs;
  const allFunds = useMemo(() => funds.map(asFund), [funds]);
  const submissionId = item?.submissionId;
  const actions = useMemo(
    () => ({
      INCOME: async (_state: FormState, form: FormData): Promise<FormState> => {
        if (!submissionId) return { error: null, done: 0 };
        const input: IncomeInput = {
          date: text(form, 'date'),
          concept: text(form, 'concept'),
          amount: text(form, 'amount'),
          fundId: text(form, 'fundId'),
          incomeClass: text(form, 'incomeClass'),
          accountId: text(form, 'accountId'),
          memberId: text(form, 'memberId'),
          anonymous: form.get('anonymous') === 'on',
        };
        const answer = await correct(submissionId, { funds: allFunds, accounts, members }, input);
        return answer.ok ? { error: null, done: Date.now() } : { error: answer.errors.join(' '), done: 0 };
      },
      EXPENSE: nothing,
    }),
    [submissionId, correct, allFunds, accounts, members],
  );
  return (
    <Sheet open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        <SheetDescription className="px-4 pt-1 md:px-6">Se guarda en este <ThisDevice /> y se envía solo si hay red.</SheetDescription>
        {item && (
          <EntryForm
            key={item.submissionId}
            type="INCOME"
            initial={{ ...item.input, ministryId: '', lineItemId: '', relatedParty: false }}
            funds={funds}
            accounts={accounts}
            ministries={[]}
            lineItems={[]}
            members={members}
            actions={actions}
            label={title}
            layout="sheet"
            onDone={onClose}
            footer={(pending) => (
              <div className="flex justify-end gap-2.5">
                <Button variant="outline" type="button" onClick={onClose} className="hidden md:inline-flex">
                  Cancelar
                </Button>
                <Button size="lg" type="submit" disabled={pending} className="h-[52px] w-full md:h-11 md:w-auto md:text-[15px]">
                  {pending ? 'Guardando…' : submit}
                </Button>
              </div>
            )}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function Row({ item, catalogs, children }: { item: StoredUnsent; catalogs: UnsentCatalogs; children?: React.ReactNode }) {
  const { who, amount, detail } = unsentSummary(item, catalogs);
  return (
    <li className="flex flex-col gap-2.5 border-t border-border px-4 py-3.5 first:border-t-0">
      <div className="flex items-baseline justify-between gap-3">
        <b className="text-[15px] break-words">{who}</b>
        <span className="font-semibold text-income tabular-nums">{amount}</span>
      </div>
      <p className="text-[13px] text-muted-foreground">{detail}</p>
      {children}
    </li>
  );
}

export function UnsentList(catalogs: UnsentCatalogs) {
  const { items, discard } = useUnsent();
  const [correcting, setCorrecting] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState<string | null>(null);
  const { rejected, waiting } = unsentCounts(items);
  const refused = items.filter((item) => item.errors);
  const kept = items.filter((item) => !item.errors);
  const find = (id: string | null) => items.find((item) => item.submissionId === id) ?? null;
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6 md:px-8 md:py-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-[28px] leading-[34px] font-semibold md:text-[32px] md:leading-10">Sin enviar</h1>
        <p className="text-sm text-muted-foreground">
          Lo hecho sin conexión en este <ThisDevice />. Se envía solo al volver la red, en este orden.
        </p>
      </header>

      {items.length === 0 && <p className="rounded-xl border border-border bg-card px-4 py-6 text-center text-muted-foreground">Nada sin enviar.</p>}

      {rejected > 0 && (
        <section aria-label="No se pudo enviar" className="overflow-hidden rounded-xl border border-destructive bg-card">
          <h2 className="flex items-center gap-2 border-b border-border px-4 py-3 font-sans text-[15px] font-semibold text-destructive">
            <CircleAlert aria-hidden="true" className="size-[18px]" />
            {`No se pudo enviar (${rejected})`}
          </h2>
          <ul>
            {refused.map((item) => (
              <Row key={item.submissionId} item={item} catalogs={catalogs}>
                <div className="rounded-lg bg-destructive-soft px-3 py-2.5 text-[14px] leading-5 text-destructive">
                  {item.errors?.map((error) => <p key={error}>{error}</p>)}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button onClick={() => setCorrecting(item.submissionId)}>
                    <Pencil aria-hidden="true" />
                    Corregir y reenviar
                  </Button>
                  <Button variant="ghost" className="text-destructive hover:bg-destructive-soft" onClick={() => setDiscarding(item.submissionId)}>
                    <Trash2 aria-hidden="true" />
                    Descartar
                  </Button>
                </div>
              </Row>
            ))}
          </ul>
        </section>
      )}

      {waiting > 0 && (
        <section aria-label="Esperando envío" className="overflow-hidden rounded-xl border border-border bg-card">
          <h2 className="border-b border-border px-4 py-3 font-sans text-[15px] font-semibold">{`Esperando envío (${waiting})`}</h2>
          <ul>
            {kept.map((item) => (
              <Row key={item.submissionId} item={item} catalogs={catalogs} />
            ))}
          </ul>
        </section>
      )}

      <CorrectUnsentSheet item={find(correcting)} catalogs={catalogs} onClose={() => setCorrecting(null)} />
      <DiscardUnsentSheet
        item={find(discarding)}
        catalogs={catalogs}
        onClose={() => setDiscarding(null)}
        onDiscard={async (item) => {
          await discard(item.submissionId);
          setDiscarding(null);
        }}
      />
    </main>
  );
}
