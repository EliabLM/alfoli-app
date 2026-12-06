'use client';

import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useState } from 'react';
import type { Fund } from '@/domain/funds';
import { incomeKind, type EntryType, type ExpenseInput } from '@/domain/ledger';
import { groupPesos } from '@/domain/money';
import type { Member } from '@/domain/members';
import { INITIAL_FORM_STATE } from '../../../form-state';
import { deleteEntryAction, editEntryAction } from '../../actions';
import { MemberPicker } from '../../income-form';

// Not in the Alfolí Design (it has no screen to edit or delete an entry): built
// with its base components and tokens, the same as "Registrar movimiento" and
// the deactivation dialog of "Miembros": 44 px touch targets, 16 px in fields,
// 10 px radius, green #1F5C45, danger #B42318.
const FIELD =
  'block h-12 w-full min-w-0 rounded-[10px] border border-[#8C877B] bg-white px-3 text-base text-[#1C1A17] outline-none focus:border-[#1F5C45] focus:ring-2 focus:ring-[#1F5C45]/25';
const BUTTON = 'h-12 rounded-[10px] px-5 text-base font-semibold disabled:opacity-60';
const PRIMARY = `${BUTTON} bg-[#1F5C45] text-white hover:bg-[#184A38]`;
const OUTLINE = `${BUTTON} border border-[#8C877B] bg-white text-[#1C1A17] hover:bg-[#EFEDE6]`;
const DANGER = `${BUTTON} bg-[#B42318] text-white hover:bg-[#8E1C12]`;
const CHIP = 'relative flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-[15px] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#1F5C45]/40';

type Option = { id: string; name: string };
type FundOption = Pick<Fund, 'id' | 'name' | 'kind'>;

function ErrorMessage({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-[10px] border border-[#F3B8B2] bg-[#FDECEA] px-3 py-2.5 text-sm text-[#B42318]">
      {error}
    </p>
  );
}

function DeleteDialog({ entryId, onCancel, onDeleted }: { entryId: string; onCancel: () => void; onDeleted: () => void }) {
  const [state, action, pending] = useActionState(deleteEntryAction, INITIAL_FORM_STATE);
  useEffect(() => {
    if (state.done) onDeleted();
    // `onDeleted` is a fresh function each render; only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#1C1A17]/50 p-4">
      <div role="alertdialog" aria-label="Borrar movimiento" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
        <h2 className="text-lg font-semibold">¿Borrar este movimiento?</h2>
        <p className="mt-2 text-sm text-[#605B52]">
          Sale del libro y los saldos se recalculan. No se puede deshacer; la bitácora guarda cómo estaba.
        </p>
        <form action={action} className="mt-4 space-y-3">
          <input type="hidden" name="entryId" value={entryId} />
          <ErrorMessage error={state.error} />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={onCancel} className={OUTLINE}>
              Cancelar
            </button>
            <button type="submit" disabled={pending} className={DANGER}>
              Borrar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/** The form to correct a pending entry, and the button to delete it. The service checks everything again. */
export function EntryEditForm({
  entryId,
  type,
  initial,
  funds,
  ministries,
  lineItems,
  members,
}: {
  entryId: string;
  type: EntryType;
  initial: ExpenseInput;
  funds: FundOption[];
  ministries: Option[];
  lineItems: Option[];
  members: Member[];
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(editEntryAction, INITIAL_FORM_STATE);
  // Controlled, so a rejected edit keeps what was typed (React resets the form after each action).
  const [date, setDate] = useState(initial.date);
  const [concept, setConcept] = useState(initial.concept);
  const [amount, setAmount] = useState(initial.amount);
  const [fundId, setFundId] = useState(initial.fundId);
  const [channel, setChannel] = useState(initial.channel);
  const ownMember = members.find((candidate) => candidate.id === initial.memberId) ?? null;
  const [member, setMember] = useState<Member | null>(ownMember);
  const [ministryId, setMinistryId] = useState(initial.ministryId);
  const [lineItemId, setLineItemId] = useState(initial.lineItemId);
  const [relatedParty, setRelatedParty] = useState(initial.relatedParty);
  const [asking, setAsking] = useState(false);

  const fund = funds.find((candidate) => candidate.id === fundId);
  const asksMember = type === 'INCOME' && fund && incomeKind({ ...fund, active: true, restricted: false }) === 'TITHE';
  const back = () => router.push('/libro');
  const isTransfer = type === 'FUND_TRANSFER' || type === 'CHANNEL_TRANSFER';

  useEffect(() => {
    if (state.done) back();
    // `back` is a fresh function each render; only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);

  if (isTransfer) {
    // A transfer is deleted and recorded again, so the two ends always agree.
    return (
      <>
        <section aria-labelledby="entry-edit-title" className="mt-6 space-y-4 rounded-xl border border-[#E2DFD6] bg-white p-4 sm:p-5">
          <h2 id="entry-edit-title" className="text-lg font-semibold">
            {type === 'FUND_TRANSFER' ? 'Traslado entre fondos' : 'Traslado entre medios'}
          </h2>
          <p className="text-sm text-[#605B52]">
            «{initial.concept}» por $ {initial.amount}. Un traslado no se edita: si hay un error, bórralo y regístralo de nuevo.
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            <button type="button" onClick={() => setAsking(true)} className={`${OUTLINE} border-[#B42318] text-[#B42318] hover:bg-[#FDECEA]`}>
              Borrar movimiento
            </button>
            <button type="button" onClick={back} className={OUTLINE}>
              Volver al libro
            </button>
          </div>
        </section>
        {asking && <DeleteDialog entryId={entryId} onCancel={() => setAsking(false)} onDeleted={back} />}
      </>
    );
  }

  return (
    <>
      <form
        action={action}
        noValidate
        aria-labelledby="entry-edit-title"
        className="mt-6 space-y-4 rounded-xl border border-[#E2DFD6] bg-white p-4 sm:p-5"
      >
        <h2 id="entry-edit-title" className="text-lg font-semibold">
          Editar movimiento
        </h2>
        <p className="text-sm text-[#605B52]">{type === 'INCOME' ? 'Es un ingreso.' : 'Es un gasto.'}</p>
        <input type="hidden" name="entryId" value={entryId} />

        <label className="block space-y-1.5 text-sm font-medium">
          Monto
          <span className="relative block">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xl text-[#605B52]">$</span>
            <input
              name="amount"
              inputMode="numeric"
              autoComplete="off"
              value={amount}
              onChange={(event) => setAmount(groupPesos(event.target.value))}
              className={`${FIELD} h-16 pl-8 text-right text-[28px] font-bold tabular-nums`}
            />
          </span>
        </label>

        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">Fondo</legend>
          <div className="flex flex-wrap gap-2">
            {funds.map((option) => (
              <label
                key={option.id}
                className={`${CHIP} ${fundId === option.id ? 'border-[1.5px] border-[#1F5C45] bg-[#E4EFE9] font-semibold text-[#1F5C45]' : 'border-[#8C877B] bg-white font-medium'}`}
              >
                <input
                  type="radio"
                  name="fundId"
                  value={option.id}
                  checked={fundId === option.id}
                  onChange={() => {
                    setFundId(option.id);
                    // Going back to the fund it had brings its member back.
                    setMember(option.id === initial.fundId ? ownMember : null);
                  }}
                  className="sr-only"
                />
                {option.name}
              </label>
            ))}
          </div>
        </fieldset>

        {asksMember && <MemberPicker members={members} member={member} onPick={setMember} />}

        {type === 'EXPENSE' && (
          <>
            <label className="block space-y-1.5 text-sm font-medium">
              Ministerio
              <select name="ministryId" value={ministryId} onChange={(event) => setMinistryId(event.target.value)} className={FIELD}>
                <option value="">Elige un ministerio</option>
                {ministries.map((ministry) => (
                  <option key={ministry.id} value={ministry.id}>
                    {ministry.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
              Rubro (opcional)
              <select name="lineItemId" value={lineItemId} onChange={(event) => setLineItemId(event.target.value)} className={FIELD}>
                <option value="">Sin rubro</option>
                {lineItems.map((lineItem) => (
                  <option key={lineItem.id} value={lineItem.id}>
                    {lineItem.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}

        <fieldset>
          <legend className="mb-2 text-sm font-medium">Medio</legend>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#F2F1EC] p-1">
            {[
              { value: 'CASH', label: 'Efectivo' },
              { value: 'TRANSFER', label: 'Transferencia' },
            ].map((option) => (
              <label
                key={option.value}
                className={`relative flex h-11 cursor-pointer items-center justify-center rounded-[9px] text-[15px] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#1F5C45]/40 ${channel === option.value ? 'bg-white font-semibold shadow-sm' : 'font-medium text-[#605B52]'}`}
              >
                <input
                  type="radio"
                  name="channel"
                  value={option.value}
                  checked={channel === option.value}
                  onChange={() => setChannel(option.value)}
                  className="sr-only"
                />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="block space-y-1.5 text-sm font-medium">
          Concepto
          <input name="concept" maxLength={200} autoComplete="off" value={concept} onChange={(event) => setConcept(event.target.value)} className={FIELD} />
        </label>

        <label className="block space-y-1.5 text-sm font-medium">
          Fecha
          <input name="date" type="date" value={date} onChange={(event) => setDate(event.target.value)} className={FIELD} />
        </label>

        {type === 'EXPENSE' && (
          <label className="flex min-h-11 items-start gap-3 text-sm">
            <input
              type="checkbox"
              name="relatedParty"
              checked={relatedParty}
              onChange={(event) => setRelatedParty(event.target.checked)}
              className="mt-0.5 size-5 shrink-0 accent-[#1F5C45]"
            />
            <span>
              Pago a una persona vinculada a la tesorería
              <span className="block text-xs text-[#605B52]">Se lista aparte para que los pastores lo revisen.</span>
            </span>
          </label>
        )}

        <ErrorMessage error={state.error} />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <button type="button" onClick={() => setAsking(true)} className={`${OUTLINE} border-[#B42318] text-[#B42318] hover:bg-[#FDECEA]`}>
            Borrar movimiento
          </button>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={back} className={OUTLINE}>
              Cancelar
            </button>
            <button type="submit" disabled={pending} className={PRIMARY}>
              {pending ? 'Guardando…' : 'Guardar cambios'}
            </button>
          </div>
        </div>
      </form>
      {asking && <DeleteDialog entryId={entryId} onCancel={() => setAsking(false)} onDeleted={back} />}
    </>
  );
}
