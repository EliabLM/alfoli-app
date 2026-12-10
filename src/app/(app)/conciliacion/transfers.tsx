'use client';

import Link from 'next/link';
import { useActionState, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Pencil } from 'lucide-react';
import { countTransferProblems, type CountSheet, type TransferLine } from '@/domain/count';
import { ANONYMOUS_TITHE } from '@/domain/ledger';
import type { Member } from '@/domain/members';
import { formatPesos } from '@/domain/money';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Segmented, segmentedItemClassName } from '@/components/ui/segmented';
import { SavedToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { INITIAL_FORM_STATE } from '../form-state';
import { AccountPicker, proposedAccount, type AccountOption } from '../libro/account-picker';
import { AmountField, MemberPicker } from '../libro/entry-form';
import { NotLoaded } from '../load-state';
import type { Reloading } from '../use-reloadable';
import { recordCountTransferAction } from './actions';
import { orOffline } from './or-offline';
import { TitheKeysHelp } from './tithe-keys-help';

// The transfers of the count, as the Design (specs 128 and 155): one form for a
// tithe or an offering, with the search and the keys of the envelopes and the
// digital account it arrived in; the list of those of the book and those of the
// count, and what arrived in each account.

type Kind = 'TITHE' | 'OFFERING';

const KINDS: readonly { value: Kind; label: string }[] = [
  { value: 'TITHE', label: 'Diezmo' },
  { value: 'OFFERING', label: 'Ofrenda' },
];

const record = orOffline(recordCountTransferAction, 'No se guardó. Revise la conexión e intente de nuevo.');

/** One transfer after another: saving leaves the form empty, on the same kind. */
function TransferForm({
  reconciliationId,
  accounts,
  members,
  onSaved,
}: {
  reconciliationId: string;
  /** The active digital accounts. */
  accounts: AccountOption[];
  members: Member[];
  onSaved: (savedId: string | undefined, accountName: string) => void;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(record, INITIAL_FORM_STATE);
  const [kind, setKind] = useState<Kind>('TITHE');
  const [member, setMember] = useState<Member | null>(null);
  const [anonymous, setAnonymous] = useState(false);
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState('');
  // The first one is «Nequi del tesorero», which every transfer proposes.
  const proposed = proposedAccount(accounts);
  const [chosen, setChosen] = useState('');
  const accountId = accounts.some((account) => account.id === chosen) ? chosen : proposed;
  // What is missing is marked only after Save, never before.
  const [tried, setTried] = useState(false);
  const amountInput = useRef<HTMLInputElement>(null);
  const conceptInput = useRef<HTMLInputElement>(null);

  const values = { kind, memberId: member?.id ?? '', anonymous, concept, amount, accountId };
  const problems = tried ? countTransferProblems(values) : {};

  function pickKind(next: Kind) {
    setKind(next);
    setMember(null);
    setAnonymous(false);
    setConcept('');
    setTried(false);
  }

  function pickMember(next: Member | null) {
    setMember(next);
    // At once, inside the touch or the key, so a phone opens its numeric keyboard.
    if (next) amountInput.current?.focus();
  }

  function markAnonymous(next: boolean) {
    setAnonymous(next);
    if (!next) return;
    setMember(null);
    amountInput.current?.focus();
  }

  /** Enter in the concept goes on to the amount, as Enter in the search does. */
  function onConceptKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    amountInput.current?.focus();
  }

  function check(event: FormEvent<HTMLFormElement>) {
    if (Object.keys(countTransferProblems(values)).length === 0) return;
    event.preventDefault();
    setTried(true);
  }

  useEffect(() => {
    if (!state.done) return;
    // Without a member or the mark the search comes back, and takes the cursor.
    setMember(null);
    setAnonymous(false);
    setConcept('');
    setAmount('');
    setChosen('');
    setTried(false);
    // An offering has no search: the cursor goes back to its first field.
    conceptInput.current?.focus();
    onSaved(state.savedId, accounts.find((account) => account.id === accountId)?.name ?? '');
    // `onSaved` is a fresh function each render; only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);

  return (
    <form action={action} onSubmit={check} noValidate aria-label="Transferencia" className="space-y-3">
      <input type="hidden" name="reconciliationId" value={reconciliationId} />
      {/* The radios have a name of their own: this one carries the kind. */}
      <input type="hidden" name="kind" value={kind} />
      <Segmented role="radiogroup" aria-label="Tipo de transferencia">
        {KINDS.map((option) => (
          <label key={option.value} className={segmentedItemClassName(kind === option.value)}>
            <input
              type="radio"
              name={`${id}-kind`}
              // The form reset after each action goes back to the default, which follows the kind.
              defaultChecked={kind === option.value}
              onChange={() => pickKind(option.value)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </Segmented>
      {kind === 'TITHE' ? (
        <MemberPicker
          members={members}
          member={member}
          onPick={pickMember}
          anonymous={anonymous}
          onAnonymous={markAnonymous}
          error={problems.member}
        />
      ) : (
        <div className="space-y-1.5">
          <label htmlFor={`${id}-concept`} className="block text-sm font-medium">
            Concepto (opcional)
          </label>
          <Input
            ref={conceptInput}
            id={`${id}-concept`}
            name="concept"
            autoComplete="off"
            placeholder="Ofrenda"
            value={concept}
            onChange={(event) => setConcept(event.target.value)}
            onKeyDown={onConceptKey}
          />
        </div>
      )}
      <AmountField value={amount} onChange={setAmount} inputRef={amountInput} error={problems.amount} />
      {/* Its radios are not controlled: a new one after each save goes back to the proposed account. */}
      <AccountPicker
        key={state.done}
        accounts={accounts}
        value={accountId}
        onChange={setChosen}
        name="accountId"
        legend="Cuenta a la que llegó"
        label="Cuenta a la que llegó"
        error={problems.account}
      />
      {kind === 'TITHE' && <TitheKeysHelp />}
      {state.error && (
        <Alert variant="destructive" role="alert">
          {state.error}
        </Alert>
      )}
      <Button size="lg" type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? 'Guardando…' : 'Guardar transferencia'}
      </Button>
    </form>
  );
}

/** Who it is from; for an offering or another fund, its concept. */
const transferName = (line: TransferLine) => line.memberName ?? (line.anonymous ? ANONYMOUS_TITHE : line.concept);

const kindName = (line: TransferLine) => ({ TITHE: 'Diezmo', OFFERING: 'Ofrenda', OTHER: line.fundName })[line.kind];

function TransferList({ lines, canWrite, newId }: { lines: TransferLine[]; canWrite: boolean; newId: string | undefined }) {
  return (
    <ul className="divide-y divide-secondary">
      {lines.map((line) => (
        <li key={line.id} className={cn('flex min-h-11 items-center gap-2 py-1.5', line.id === newId && '-mx-2 rounded bg-new-row px-2')}>
          <span className="min-w-0 flex-1">
            <span className={cn('block text-[15px] font-semibold break-words', line.anonymous && 'italic')}>{transferName(line)}</span>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
              {kindName(line)} · Llegó a {line.accountName}
              <Badge variant={line.fromCount ? 'reconciled' : 'restricted'}>{line.fromCount ? 'Desde el conteo' : 'Desde el libro'}</Badge>
            </span>
          </span>
          <span className="font-bold whitespace-nowrap tabular-nums">{formatPesos(line.amount)}</span>
          {canWrite && (
            // Corrected in its own screen, as an envelope, which comes back here.
            <Button asChild variant="ghost" size="icon">
              <Link href={`/libro/${line.id}/editar?volver=conciliacion`} aria-label={`Corregir ${transferName(line)}`}>
                <Pencil aria-hidden="true" />
              </Link>
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

function Subtotal({ label, amount, testId }: { label: string; amount: bigint; testId: string }) {
  return (
    <p className="text-sm">
      {label}{' '}
      <b data-testid={testId} className="font-serif text-lg tabular-nums">
        {formatPesos(amount)}
      </b>
    </p>
  );
}

/** What arrived in each digital account, and all of it (Design, spec 155). */
function ByAccount({ transfers }: { transfers: CountSheet['transfers'] }) {
  return (
    <dl data-testid="transfers-by-account" className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 border-t border-border pt-3 text-sm">
      {transfers.byAccount.map((line) => (
        <div key={line.accountId} className="contents">
          <dt className="min-w-0 break-words text-muted-foreground">En {line.name}</dt>
          <dd className="text-right font-semibold tabular-nums">{formatPesos(line.total)}</dd>
        </div>
      ))}
      <dt className="font-semibold">Total transferencias</dt>
      <dd className="text-right font-serif text-lg font-bold tabular-nums">{formatPesos(transfers.total)}</dd>
    </dl>
  );
}

export function Transfers({
  reconciliationId,
  transfers,
  accounts,
  members,
  canWrite,
  reloading,
  onSaved,
}: {
  reconciliationId: string;
  transfers: CountSheet['transfers'];
  /** Every account of the church with its balance; the form offers the active digital ones. */
  accounts: AccountOption[];
  members: Member[];
  canWrite: boolean;
  reloading: Reloading;
  onSaved: () => void;
}) {
  const [newId, setNewId] = useState<string>();
  const [saved, setSaved] = useState(0);
  const [savedIn, setSavedIn] = useState('');
  const current = reloading.status === 'ready';
  const digital = accounts.filter((account) => account.active && account.kind !== 'CASH');

  return (
    <>
      {canWrite && digital.length === 0 && (
        <Alert variant="warning" role="alert">
          <p>No hay cuentas digitales activas, así que no se puede anotar una transferencia.</p>
          <Link href="/cuentas" className="font-semibold underline">
            Crear o reactivar una en Cuentas
          </Link>
        </Alert>
      )}
      {canWrite && digital.length > 0 && (
        // Without the list it is not offered: saving again would record it twice.
        <div hidden={!current}>
          <TransferForm
            reconciliationId={reconciliationId}
            // Without the book, the accounts go without a balance: it would be the one of before.
            accounts={current ? digital : digital.map((account) => ({ ...account, balance: null }))}
            members={members}
            onSaved={(savedId, accountName) => {
              setNewId(savedId);
              setSavedIn(accountName);
              setSaved((count) => count + 1);
              onSaved();
            }}
          />
        </div>
      )}
      <NotLoaded reloading={reloading} what="las transferencias" />
      {current && (
        <>
          {transfers.lines.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aún no hay transferencias en esta quincena.</p>
          ) : (
            <TransferList lines={transfers.lines} canWrite={canWrite} newId={newId} />
          )}
          <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-border pt-3">
            <Subtotal label="Diezmos" amount={transfers.tithes} testId="transfers-tithes" />
            <Subtotal label="Ofrendas" amount={transfers.offerings} testId="transfers-offerings" />
            {/* The Design does not draw them: without this line, what went to another fund would be in no total. */}
            {transfers.others > 0n && <Subtotal label="Otros fondos" amount={transfers.others} testId="transfers-others" />}
          </div>
          <ByAccount transfers={transfers} />
        </>
      )}
      {saved > 0 && (
        <SavedToast key={saved} onDone={() => setSaved(0)}>
          {`Transferencia guardada en ${savedIn}.`}
        </SavedToast>
      )}
    </>
  );
}
