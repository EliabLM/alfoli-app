'use client';

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Plus } from 'lucide-react';
import type { Member } from '@/domain/members';
import type { TitheTotals } from '@/domain/tithe-of-tithes';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { SavedToast, Toast } from '@/components/ui/toast';
import type { FormState } from '../form-state';
import type { Reloading } from '../use-reloadable';
import { recordExpenseAction, recordIncomeAction } from './actions';
import { EntryForm, type EntryKind, type FundOption } from './entry-form';

type Option = { id: string; name: string };
type Notice = { id: number; kind: EntryKind; warnings: string[] };

const ACTIONS = { INCOME: recordIncomeAction, EXPENSE: recordExpenseAction };
const TITLE: Record<EntryKind, string> = { INCOME: 'Registrar ingreso', EXPENSE: 'Registrar gasto' };

type Start = (kind: EntryKind) => void;
const RecordContext = createContext<Start | null>(null);

function useStart(): Start {
  const start = useContext(RecordContext);
  if (!start) throw new Error('The record buttons go inside RecordEntryProvider.');
  return start;
}

/**
 * "Registrar movimiento" of the Design. On a desktop, a button for each kind
 * opens the side panel; on a phone, the Registrar button opens the whole
 * screen with the Ingreso | Gasto tabs. After saving it closes and says so,
 * with the warnings of the funds when there are any: they never block. After a
 * tithe it stays open for the next one and says so inside.
 *
 * The provider wraps the whole page and holds the panel, so it stays open and
 * mounted while the page refreshes after saving, even when the button that
 * opened it goes away (the empty book's card).
 */
export function RecordEntryProvider({
  funds,
  ministries,
  lineItems,
  members,
  today,
  incomeDate,
  titheTotals,
  reloading,
  onSaved,
  children,
}: {
  funds: FundOption[];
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
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<EntryKind>('INCOME');
  const [notice, setNotice] = useState<Notice | null>(null);

  const start = useCallback((kind: EntryKind) => {
    setType(kind);
    setNotice(null);
    setOpen(true);
  }, []);
  const done = (state: FormState, another: boolean) => {
    if (!another) setOpen(false);
    onSaved(state.savedId);
    setNotice({ id: state.done, kind: type, warnings: state.warnings ?? [] });
  };
  const saved = notice?.kind === 'EXPENSE' ? 'Gasto guardado' : 'Ingreso guardado';
  const close = () => setNotice(null);
  // Inside the panel while it is open: outside it, the modal panel takes the clicks and the screen reader.
  const toast =
    notice &&
    (notice.warnings.length > 0 ? (
      <Toast variant="warning" onClose={close}>
        <p className="font-semibold">{saved}, con avisos.</p>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          {notice.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      </Toast>
    ) : open ? (
      <SavedToast key={notice.id} onDone={close}>
        {saved}.
      </SavedToast>
    ) : (
      <Toast onClose={close}>{saved}.</Toast>
    ));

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
              <span className="md:hidden">Registrar movimiento</span>
              <span className="hidden md:inline">{TITLE[type]}</span>
            </SheetTitle>
          </SheetHeader>
          <SheetDescription>Monto, fondo, medio, concepto y fecha del movimiento.</SheetDescription>
          <EntryForm
            type={type}
            onTypeChange={setType}
            initial={{ date: today, concept: '', amount: '', fundId: '', channel: 'CASH', memberId: '', ministryId: '', lineItemId: '', relatedParty: false }}
            incomeDate={incomeDate}
            titheTotals={titheTotals}
            reloading={reloading}
            funds={funds}
            ministries={ministries}
            lineItems={lineItems}
            members={members}
            actions={ACTIONS}
            label={TITLE[type]}
            layout="sheet"
            onDone={done}
            footer={(pending) => (
              <div className="flex justify-end gap-2.5">
                <Button variant="outline" type="button" onClick={() => setOpen(false)} className="hidden md:inline-flex">
                  Cancelar
                </Button>
                <Button size="lg" type="submit" disabled={pending} className="h-[52px] w-full md:h-11 md:w-auto md:text-[15px]">
                  {pending ? 'Guardando…' : type === 'INCOME' ? 'Guardar ingreso' : 'Guardar gasto'}
                </Button>
              </div>
            )}
          />
          {open && toast}
        </SheetContent>
      </Sheet>

      {!open && toast}
    </RecordContext.Provider>
  );
}

/** The desktop buttons and, unless the book is empty, the phone's Registrar button. */
export function RecordButtons({ bookEmpty }: { bookEmpty: boolean }) {
  const start = useStart();
  return (
    <>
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
