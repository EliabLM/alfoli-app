'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { ArrowDown, ArrowLeftRight, ArrowUp, Plus } from 'lucide-react';
import type { Member } from '@/domain/members';
import type { TitheTotals } from '@/domain/tithe-of-tithes';
import { Button } from '@/components/ui/button';
import { Segmented, segmentedItemClassName } from '@/components/ui/segmented';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { SavedToast, Toast } from '@/components/ui/toast';
import type { FormState } from '../form-state';
import type { Reloading } from '../use-reloadable';
import { IphoneInstallNotice } from '../offline/iphone-install-notice';
import { useNeedsConnection, useOfflineMode } from '../offline/offline-mode';
import { KeptUnsentNote, UnsentSaved, useRecordUnsent } from '../offline/record-unsent';
import { useSendOnce } from '../use-send-once';
import { recordExpenseAction, recordIncomeAction } from './actions';
import { proposedAccount, type AccountOption } from './account-picker';
import { useMemberCatalog } from './member-catalog';
import { asFund, EntryForm, type EntryKind, type FundOption } from './entry-form';
import { AccountTransferForm } from './transfer-forms';

type Option = { id: string; name: string };
type Notice = { id: number; message: ReactNode; warnings: string[] };

const TITLE: Record<EntryKind, string> = { INCOME: 'Registrar ingreso', EXPENSE: 'Registrar gasto' };
const ACCOUNT_TRANSFER = 'Trasladar entre cuentas';

type Opening = EntryKind | 'ACCOUNT_TRANSFER';
type Start = (opening: Opening) => void;
const RecordContext = createContext<Start | null>(null);

function useStart(): Start {
  const start = useContext(RecordContext);
  if (!start) throw new Error('The record buttons go inside RecordEntryProvider.');
  return start;
}

function transferOf(accounts: readonly AccountOption[], accountId: string | undefined): { from?: string; to?: string } | undefined {
  const account = accounts.find((candidate) => candidate.id === accountId && candidate.active);
  if (!account) return undefined;
  return (account.balance ?? 0n) < 0n ? { to: account.id } : { from: account.id };
}

const asCatalog = (items: readonly Option[]) => items.map((item) => ({ ...item, active: true, protected: false }));

function NewEntryForm({ onEarlier, ...props }: Omit<ComponentProps<typeof EntryForm>, 'actions'> & { onEarlier: () => void }) {
  const offline = useNeedsConnection();
  const funds = useMemo(() => props.funds.map(asFund), [props.funds]);
  const ministries = useMemo(() => asCatalog(props.ministries), [props.ministries]);
  const lineItems = useMemo(() => asCatalog(props.lineItems), [props.lineItems]);
  const keeping = useOfflineMode();
  const [members] = useMemberCatalog(props.members);
  const unsent = useRecordUnsent({ funds, accounts: props.accounts, members, ministries, lineItems });
  const income = useSendOnce(recordIncomeAction, onEarlier, keeping ? unsent.INCOME : undefined);
  const expense = useSendOnce(recordExpenseAction, onEarlier, keeping ? unsent.EXPENSE : undefined);
  const actions = { INCOME: offline ? unsent.INCOME : income, EXPENSE: offline ? unsent.EXPENSE : expense };
  return <EntryForm {...props} actions={actions} />;
}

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
  accounts: AccountOption[];
  ministries: Option[];
  lineItems: Option[];
  members: Member[];
  today: string;
  incomeDate: string;
  titheTotals: TitheTotals;
  reloading: Reloading;
  onSaved: (entryId?: string) => void;
  transferWith?: string;
  recordTithe?: boolean;
  children: ReactNode;
}) {
  const [transfer, setTransfer] = useState(() => transferOf(accounts, transferWith));
  const [startFund, setStartFund] = useState(() => (recordTithe ? (funds.find((fund) => fund.kind === 'GENERAL')?.id ?? '') : ''));
  const [open, setOpen] = useState(Boolean(transfer) || Boolean(startFund));
  const [type, setType] = useState<EntryKind>('INCOME');
  const [transferring, setTransferring] = useState(Boolean(transfer));
  const [notice, setNotice] = useState<Notice | null>(null);
  const offline = useNeedsConnection();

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
    const message = state.unsent ? <UnsentSaved /> : type === 'EXPENSE' ? 'Gasto guardado.' : 'Ingreso guardado.';
    setNotice({ id: state.done, message, warnings: state.warnings ?? [] });
  };
  const transferred = (message: ReactNode, warnings: string[]) => {
    setOpen(false);
    onSaved();
    setNotice({ id: Date.now(), message, warnings });
  };
  const close = () => setNotice(null);
  const toast =
    notice &&
    (notice.warnings.length > 0 ? (
      <Toast variant="warning" onClose={close}>
        <p className="font-semibold">{typeof notice.message === 'string' ? notice.message.replace(/\.$/, '') : notice.message}, con avisos.</p>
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
          <IphoneInstallNotice className="mx-4 mt-3 md:mx-6" />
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
              <AccountTransferForm funds={funds} accounts={accounts} today={today} initial={transfer} onSaved={transferred} onEarlier={() => onSaved()} footer={cancel} />
            </div>
          ) : (
            <NewEntryForm
              onEarlier={() => onSaved()}
              type={type}
              onTypeChange={setType}
              initial={{
                date: today,
                concept: '',
                amount: '',
                fundId: startFund,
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
              label={TITLE[type]}
              layout="sheet"
              onDone={done}
              footer={(pending) => (
                <div className="flex flex-col gap-3">
                  {offline && <KeptUnsentNote />}
                  <div className="flex justify-end gap-2.5">
                    {cancel}
                    <Button size="lg" type="submit" disabled={pending} className="h-[52px] w-full md:h-11 md:w-auto md:text-[15px]">
                      {pending ? 'Guardando…' : type === 'INCOME' ? 'Guardar ingreso' : 'Guardar gasto'}
                    </Button>
                  </div>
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

export function RecordButtons({ bookEmpty }: { bookEmpty: boolean }) {
  const start = useStart();
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2.5">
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
      </div>
    </div>
  );
}

export function RecordFirstButton() {
  const start = useStart();
  return (
    <Button size="lg" className="w-full" onClick={() => start('INCOME')}>
      Registrar un movimiento
    </Button>
  );
}
