'use client';

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowLeftRight, ArrowUp, Plus } from 'lucide-react';
import type { Member } from '@/domain/members';
import type { TitheTotals } from '@/domain/tithe-of-tithes';
import { Button } from '@/components/ui/button';
import { Segmented, segmentedItemClassName } from '@/components/ui/segmented';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { SavedToast, Toast } from '@/components/ui/toast';
import type { FormState } from '../form-state';
import type { Reloading } from '../use-reloadable';
import { recordExpenseAction, recordIncomeAction } from './actions';
import { proposedAccount, type AccountOption } from './account-picker';
import { EntryForm, type EntryKind, type FundOption } from './entry-form';
import { AccountTransferForm } from './transfer-forms';

type Option = { id: string; name: string };
/** What was saved: the message the toast says, and the warnings, which never block. */
type Notice = { id: number; message: string; warnings: string[] };

const ACTIONS = { INCOME: recordIncomeAction, EXPENSE: recordExpenseAction };
const TITLE: Record<EntryKind, string> = { INCOME: 'Registrar ingreso', EXPENSE: 'Registrar gasto' };
const ACCOUNT_TRANSFER = 'Trasladar entre cuentas';

/** What the panel opens to: an income, an expense or a transfer between accounts. */
type Opening = EntryKind | 'ACCOUNT_TRANSFER';
type Start = (opening: Opening) => void;
const RecordContext = createContext<Start | null>(null);

function useStart(): Start {
  const start = useContext(RecordContext);
  if (!start) throw new Error('The record buttons go inside RecordEntryProvider.');
  return start;
}

/**
 * The transfer that moves the money of an account somewhere else: out of it,
 * or into it when it is below zero. Nothing for an account that is not there.
 */
function transferOf(accounts: readonly AccountOption[], accountId: string | undefined): { from?: string; to?: string } | undefined {
  const account = accounts.find((candidate) => candidate.id === accountId && candidate.active);
  if (!account) return undefined;
  return (account.balance ?? 0n) < 0n ? { to: account.id } : { from: account.id };
}

/**
 * "Registrar movimiento" of the Design. On a desktop, a button for each kind
 * opens the side panel, with the Registrar | Trasladar entre cuentas tabs; on
 * a phone, the Registrar button opens the whole screen with the Ingreso | Gasto
 * tabs, and the button of the header «Trasladar entre cuentas» a screen of its
 * own (spec 155). After saving it closes and says so, with the warnings when
 * there are any: they never block. After a tithe it stays open for the next
 * one and says so inside.
 *
 * The provider wraps the whole page and holds the panel, so it stays open and
 * mounted while the page refreshes after saving, even when the button that
 * opened it goes away (the empty book's card).
 */
export function RecordEntryProvider({
  funds,
  accounts,
  ministries,
  lineItems,
  members,
  today,
  incomeDate,
  titheTotals,
  reloading,
  onSaved,
  transferWith,
  recordTithe = false,
  children,
}: {
  funds: FundOption[];
  /** Every account of the church with its balance in the book. */
  accounts: AccountOption[];
  ministries: Option[];
  lineItems: Option[];
  members: Member[];
  today: string;
  /** The date a new income proposes; an expense proposes `today`. */
  incomeDate: string;
  /** Shown while recording a tithe; they follow each save. */
  titheTotals: TitheTotals;
  /** Whether they could be loaded again after the last save. */
  reloading: Reloading;
  /** Called after an entry is saved, with its id, for the book to load again. */
  onSaved: (entryId?: string) => void;
  /** An account to move money out of (or into): the panel opens on that transfer (issue 160). */
  transferWith?: string;
  /** «Registrar diezmo» of the home page: the panel opens on an income of the tithes fund (issue 182). */
  recordTithe?: boolean;
  children: ReactNode;
}) {
  // How the screen was opened, read once: the accounts of the transfer the panel starts with.
  const [transfer, setTransfer] = useState(() => transferOf(accounts, transferWith));
  // «Registrar diezmo» of the home page: the fund the first income starts on, until the panel is opened again.
  const [startFund, setStartFund] = useState(() => (recordTithe ? (funds.find((fund) => fund.kind === 'GENERAL')?.id ?? '') : ''));
  const [open, setOpen] = useState(Boolean(transfer) || Boolean(startFund));
  const [type, setType] = useState<EntryKind>('INCOME');
  const [transferring, setTransferring] = useState(Boolean(transfer));
  const [notice, setNotice] = useState<Notice | null>(null);

  const start = useCallback((opening: Opening) => {
    setTransfer(undefined);
    setStartFund('');
    setTransferring(opening === 'ACCOUNT_TRANSFER');
    if (opening !== 'ACCOUNT_TRANSFER') setType(opening);
    setNotice(null);
    setOpen(true);
  }, []);
  const done = (state: FormState, another: boolean) => {
    if (!another) setOpen(false);
    onSaved(state.savedId);
    setNotice({ id: state.done, message: type === 'EXPENSE' ? 'Gasto guardado.' : 'Ingreso guardado.', warnings: state.warnings ?? [] });
  };
  const transferred = (message: string, warnings: string[]) => {
    setOpen(false);
    onSaved();
    setNotice({ id: Date.now(), message, warnings });
  };
  const close = () => setNotice(null);
  // Inside the panel while it is open: outside it, the modal panel takes the clicks and the screen reader.
  const toast =
    notice &&
    (notice.warnings.length > 0 ? (
      <Toast variant="warning" onClose={close}>
        <p className="font-semibold">{notice.message.replace(/\.$/, '')}, con avisos.</p>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          {notice.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      </Toast>
    ) : open ? (
      <SavedToast key={notice.id} onDone={close}>
        {notice.message}
      </SavedToast>
    ) : (
      <Toast onClose={close}>{notice.message}</Toast>
    ));
  const cancel = (
    <Button variant="outline" type="button" onClick={() => setOpen(false)} className="hidden md:inline-flex">
      Cancelar
    </Button>
  );

  return (
    <RecordContext.Provider value={start}>
      {children}

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          onEscapeKeyDown={(event) => {
            // Escape on an open list of members closes the list, not the panel.
            if (event.target instanceof Element && event.target.matches('[role="combobox"][aria-expanded="true"]')) event.preventDefault();
          }}
        >
          <SheetHeader>
            <SheetTitle>
              {transferring ? (
                ACCOUNT_TRANSFER
              ) : (
                <>
                  <span className="md:hidden">Registrar movimiento</span>
                  <span className="hidden md:inline">{TITLE[type]}</span>
                </>
              )}
            </SheetTitle>
          </SheetHeader>
          <SheetDescription>
            {transferring ? 'Monto, fondo y las dos cuentas del traslado.' : 'Monto, fondo, cuenta, concepto y fecha del movimiento.'}
          </SheetDescription>
          {/* On a desktop the panel goes from one to the other (Design); on a phone each one is a screen of its own. */}
          <Segmented role="tablist" aria-label="Qué registrar" className="mx-4 mt-3 hidden md:mx-6 md:grid">
            <button type="button" role="tab" aria-selected={!transferring} onClick={() => setTransferring(false)} className={segmentedItemClassName(!transferring)}>
              Registrar
            </button>
            <button type="button" role="tab" aria-selected={transferring} onClick={() => setTransferring(true)} className={segmentedItemClassName(transferring)}>
              {ACCOUNT_TRANSFER}
            </button>
          </Segmented>
          {transferring ? (
            <div className="flex-1 overflow-y-auto p-4 md:px-6 md:py-5">
              <AccountTransferForm funds={funds} accounts={accounts} today={today} initial={transfer} onSaved={transferred} footer={cancel} />
            </div>
          ) : (
            <EntryForm
              type={type}
              onTypeChange={setType}
              initial={{
                date: today,
                concept: '',
                amount: '',
                fundId: startFund,
                // «Registrar diezmo» starts on «Diezmo»: a tithe of the fund General (issue 162).
                incomeClass: startFund ? 'TITHE' : '',
                accountId: proposedAccount(accounts),
                memberId: '',
                ministryId: '',
                lineItemId: '',
                relatedParty: false,
              }}
              incomeDate={incomeDate}
              titheTotals={titheTotals}
              reloading={reloading}
              funds={funds}
              accounts={accounts}
              ministries={ministries}
              lineItems={lineItems}
              members={members}
              actions={ACTIONS}
              label={TITLE[type]}
              layout="sheet"
              onDone={done}
              footer={(pending) => (
                <div className="flex justify-end gap-2.5">
                  {cancel}
                  <Button size="lg" type="submit" disabled={pending} className="h-[52px] w-full md:h-11 md:w-auto md:text-[15px]">
                    {pending ? 'Guardando…' : type === 'INCOME' ? 'Guardar ingreso' : 'Guardar gasto'}
                  </Button>
                </div>
              )}
            />
          )}
          {open && toast}
        </SheetContent>
      </Sheet>

      {!open && toast}
    </RecordContext.Provider>
  );
}

/**
 * The desktop buttons and, unless the book is empty, the phone's Registrar
 * button; and on both, the button of «Trasladar entre cuentas».
 */
export function RecordButtons({ bookEmpty }: { bookEmpty: boolean }) {
  const start = useStart();
  return (
    <>
      {!bookEmpty && (
        <Button variant="outline" size="icon" aria-label={ACCOUNT_TRANSFER} title={ACCOUNT_TRANSFER} onClick={() => start('ACCOUNT_TRANSFER')} className="size-11 shrink-0">
          <ArrowLeftRight aria-hidden="true" className="size-5" />
        </Button>
      )}
      <div className="hidden gap-2.5 md:flex">
        <Button variant="outline" onClick={() => start('EXPENSE')}>
          <ArrowDown aria-hidden="true" />
          Registrar gasto
        </Button>
        <Button onClick={() => start('INCOME')}>
          <ArrowUp aria-hidden="true" />
          Registrar ingreso
        </Button>
      </div>
      {!bookEmpty && (
        <Button
          onClick={() => start('INCOME')}
          className="fixed right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 h-14 rounded-2xl pr-[22px] pl-[18px] text-base shadow-lg shadow-primary/35 md:hidden"
        >
          <Plus aria-hidden="true" className="size-[22px]" />
          Registrar
        </Button>
      )}
    </>
  );
}

/** The button of the distribution in the count of a reconciliation: it opens the expense. */
export function RecordExpenseButton() {
  const start = useStart();
  return (
    <Button variant="outline" size="lg" className="w-full sm:w-auto" onClick={() => start('EXPENSE')}>
      <ArrowDown aria-hidden="true" />
      Registrar gasto
    </Button>
  );
}

/** The one button of the empty book's card. */
export function RecordFirstButton() {
  const start = useStart();
  return (
    <Button size="lg" className="w-full" onClick={() => start('INCOME')}>
      Registrar un movimiento
    </Button>
  );
}
