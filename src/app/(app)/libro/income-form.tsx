'use client';

import Link from 'next/link';
import { useActionState, useEffect, useMemo, useState } from 'react';
import { incomeKind } from '@/domain/ledger';
import { groupPesos } from '@/domain/money';
import { searchMembers, type Member } from '@/domain/members';
import type { Fund } from '@/domain/funds';
import { INITIAL_FORM_STATE } from '../form-state';
import { recordIncomeAction } from './actions';

// Screen "Registrar movimiento" of the Alfolí Design (desktop and phone):
// 44 px touch targets, 16 px in fields (no zoom on a phone), 10 px radius,
// green #1F5C45, fund chips and the member found while typing.
const FIELD =
  'block h-12 w-full min-w-0 rounded-[10px] border border-[#8C877B] bg-white px-3 text-base text-[#1C1A17] outline-none focus:border-[#1F5C45] focus:ring-2 focus:ring-[#1F5C45]/25';
const PRIMARY =
  'h-12 w-full rounded-[10px] bg-[#1F5C45] px-5 text-base font-semibold text-white hover:bg-[#184A38] disabled:opacity-60 sm:w-auto';
const CHIP = 'relative flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-[15px] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#1F5C45]/40';
const MAX_RESULTS = 4;

type FundOption = Pick<Fund, 'id' | 'name' | 'kind'>;

/** The member who gave a tithe, found while typing (story 17): the same search as the Miembros screen. */
export function MemberPicker({
  members,
  member,
  onPick,
}: {
  members: Member[];
  member: Member | null;
  onPick: (member: Member | null) => void;
}) {
  const [query, setQuery] = useState('');
  const results = useMemo(() => searchMembers(members, query, { activeOnly: true }), [members, query]);
  const shown = results.slice(0, MAX_RESULTS);

  return (
    <div className="space-y-1.5">
      <label htmlFor="member-search" className="block text-sm font-medium">
        Miembro que diezma
      </label>
      <input type="hidden" name="memberId" value={member?.id ?? ''} />
      {member ? (
        <div className="flex h-12 items-center gap-2 rounded-[10px] border border-[#1F5C45] bg-[#E4EFE9] pl-3 pr-1.5">
          <span className="min-w-0 flex-1 truncate text-base font-semibold text-[#1F5C45]">{member.name}</span>
          <button
            type="button"
            aria-label="Cambiar miembro"
            onClick={() => onPick(null)}
            className="flex size-10 items-center justify-center rounded-lg text-[#1F5C45] hover:bg-[#1F5C45]/10"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-[10px] border border-[#8C877B] bg-white focus-within:border-[#1F5C45] focus-within:ring-2 focus-within:ring-[#1F5C45]/25">
          <input
            id="member-search"
            type="search"
            autoComplete="off"
            placeholder="Escriba el nombre o el apellido"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="block h-12 w-full min-w-0 bg-transparent px-3 text-base outline-none"
          />
          {shown.map((candidate) => (
            <button
              key={candidate.id}
              type="button"
              onClick={() => onPick(candidate)}
              className="flex min-h-11 w-full items-center gap-1 border-t border-[#EFEDE6] px-3 py-2 text-left text-[15px] hover:bg-[#F2F1EC]"
            >
              <span className="min-w-0 break-words">{candidate.name}</span>
              <span className="shrink-0 text-[#605B52]">· {candidate.type === 'FAMILY' ? 'familia' : 'persona'}</span>
            </button>
          ))}
          {results.length === 0 && (
            <p className="border-t border-[#EFEDE6] px-3 py-2.5 text-sm text-[#605B52]">
              No hay un miembro con ese nombre. Créelo en{' '}
              <Link href="/miembros" className="font-medium text-[#1F5C45] underline">
                Miembros
              </Link>
              .
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** The form to record an income; the service checks everything and reports every problem at once. */
export function IncomeForm({ funds, members, today }: { funds: FundOption[]; members: Member[]; today: string }) {
  const [state, action, pending] = useActionState(recordIncomeAction, INITIAL_FORM_STATE);
  // Controlled, so a rejected income keeps what was typed (React resets the form after each action).
  const [date, setDate] = useState(today);
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState('');
  const [fundId, setFundId] = useState('');
  const [channel, setChannel] = useState('');
  const [member, setMember] = useState<Member | null>(null);

  const fund = funds.find((candidate) => candidate.id === fundId);
  const kind = fund ? incomeKind({ ...fund, active: true, restricted: false }) : 'OTHER';
  // Only a tithe carries a member; an offering never does, even from an envelope.
  const asksMember = kind === 'TITHE';
  const conceptHint = kind === 'TITHE' ? 'Diezmo' : kind === 'OFFERING' ? 'Ofrenda' : null;

  // After a recorded income the form is ready for the next one, keeping the date.
  useEffect(() => {
    if (!state.done) return;
    setConcept('');
    setAmount('');
    setFundId('');
    setChannel('');
    setMember(null);
  }, [state.done]);

  return (
    <form
      action={action}
      noValidate
      aria-labelledby="income-form-title"
      className="mt-6 space-y-4 rounded-xl border border-[#E2DFD6] bg-white p-4 sm:p-5"
    >
      <h2 id="income-form-title" className="text-lg font-semibold">
        Registrar un ingreso
      </h2>
      <label className="block space-y-1.5 text-sm font-medium">
        Monto
        <span className="relative block">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xl text-[#605B52]">$</span>
          <input
            name="amount"
            inputMode="numeric"
            autoComplete="off"
            placeholder="0"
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
                  setMember(null);
                }}
                className="sr-only"
              />
              {option.name}
            </label>
          ))}
        </div>
      </fieldset>

      {asksMember && <MemberPicker members={members} member={member} onPick={setMember} />}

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
        <input
          name="concept"
          maxLength={200}
          autoComplete="off"
          placeholder={conceptHint ? `${conceptHint} (se completa solo)` : 'Ej.: venta de empanadas'}
          value={concept}
          onChange={(event) => setConcept(event.target.value)}
          className={FIELD}
        />
      </label>

      <label className="block space-y-1.5 text-sm font-medium">
        Fecha
        <input name="date" type="date" value={date} onChange={(event) => setDate(event.target.value)} className={FIELD} />
        <span className="block text-[13px] font-normal text-[#605B52]">
          La fecha real. Si es de una quincena ya conciliada, entra en la próxima conciliación.
        </span>
      </label>

      {state.error && (
        <p role="alert" className="rounded-[10px] border border-[#F3B8B2] bg-[#FDECEA] px-3 py-2.5 text-sm text-[#B42318]">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className={PRIMARY}>
        {pending ? 'Registrando…' : 'Registrar ingreso'}
      </button>
    </form>
  );
}
