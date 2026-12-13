'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useState } from 'react';
import { type EntryType, type ExpenseInput } from '@/domain/ledger';
import { formatPesos, parsePesos } from '@/domain/money';
import type { Member } from '@/domain/members';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { INITIAL_FORM_STATE } from '../../../form-state';
import { orOffline } from '../../../or-offline';
import { deleteEntryAction, editEntryAction } from '../../actions';
import { EntryForm, type AccountOption, type FundOption } from '../../entry-form';

type Option = { id: string; name: string };

const edit = orOffline(editEntryAction);
const remove = orOffline(deleteEntryAction, 'No se borró. Revise la conexión e intente de nuevo.');
const EDIT_ACTIONS = { INCOME: edit, EXPENSE: edit };

function DeleteDialog({ entryId, onCancel, onDeleted }: { entryId: string; onCancel: () => void; onDeleted: () => void }) {
  const [state, action, pending] = useActionState(remove, INITIAL_FORM_STATE);
  useEffect(() => {
    if (state.done) onDeleted();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4">
      <div role="alertdialog" aria-label="Borrar movimiento" className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow)]">
        <h2 className="text-xl font-semibold">¿Borrar este movimiento?</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Sale del libro y los saldos se recalculan. No se puede deshacer; la bitácora guarda cómo estaba.
        </p>
        <form action={action} className="mt-4 space-y-3">
          <input type="hidden" name="entryId" value={entryId} />
          {state.error && (
            <Alert variant="destructive" role="alert">
              {state.error}
            </Alert>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" size="lg" type="button" onClick={onCancel}>
              Cancelar
            </Button>
            <Button variant="destructive" size="lg" type="submit" disabled={pending}>
              Borrar
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

function formatInitialAmount(text: string): string {
  const parsed = parsePesos(text);
  return parsed.ok ? formatPesos(parsed.cents) : text;
}

export function EntryEditForm({
  entryId,
  returnTo,
  type,
  initial,
  funds,
  accounts,
  ministries,
  lineItems,
  members,
}: {
  entryId: string;
  returnTo: string;
  type: EntryType;
  initial: ExpenseInput;
  funds: FundOption[];
  accounts: AccountOption[];
  ministries: Option[];
  lineItems: Option[];
  members: Member[];
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [warnings, setWarnings] = useState<string[] | null>(null);
  const back = () => router.push(returnTo);
  const backLabel = returnTo.startsWith('/fondos/') ? 'Volver al fondo' : returnTo === '/conciliacion' ? 'Volver a la conciliación' : 'Volver al libro';

  if (type !== 'INCOME' && type !== 'EXPENSE') {
    const [heading, advice] = {
      FUND_TRANSFER: ['Traslado entre fondos', 'Un traslado no se edita: si hay un error, bórrelo y regístrelo de nuevo.'],
      ACCOUNT_TRANSFER: ['Traslado entre cuentas', 'Un traslado no se edita: si hay un error, bórrelo y regístrelo de nuevo.'],
      OPENING_BALANCE: ['Saldo inicial', 'Un saldo inicial no se edita aquí: corríjalo en la conciliación.'],
      REVERSAL: ['Anulación', 'Una anulación no se edita: si hay un error, bórrela y anule de nuevo.'],
    }[type];
    return (
      <>
        <Card asChild>
          <section aria-labelledby="entry-edit-title" className="space-y-4 p-4 sm:p-5">
            <h2 id="entry-edit-title" className="text-lg font-semibold">
              {heading}
            </h2>
            <p className="text-sm text-muted-foreground">
              «{initial.concept}» por {formatInitialAmount(initial.amount)}. {advice}
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
              <Button variant="destructive-outline" size="lg" type="button" onClick={() => setAsking(true)}>
                Borrar movimiento
              </Button>
              <Button variant="outline" size="lg" type="button" onClick={back}>
                {backLabel}
              </Button>
            </div>
          </section>
        </Card>
        {asking && <DeleteDialog entryId={entryId} onCancel={() => setAsking(false)} onDeleted={back} />}
      </>
    );
  }

  if (warnings) {
    return (
      <Alert variant="warning" role="status">
        <p className="font-semibold">Cambios guardados, con avisos.</p>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
        <Button asChild className="mt-3">
          <Link href={returnTo}>{backLabel}</Link>
        </Button>
      </Alert>
    );
  }

  return (
    <>
      <Card className="p-4 sm:p-5">
        <p className="mb-4 text-sm text-muted-foreground">{type === 'INCOME' ? 'Es un ingreso.' : 'Es un gasto.'}</p>
        {initial.anonymous && (
          <Alert variant="info" className="mb-4">
            Corrigiendo un diezmo anónimo pendiente
          </Alert>
        )}
        <EntryForm
          type={type}
          initial={initial}
          hidden={{ entryId }}
          funds={funds}
          accounts={accounts}
          ministries={ministries}
          lineItems={lineItems}
          members={members}
          actions={EDIT_ACTIONS}
          label="Editar movimiento"
          layout="page"
          onDone={(state) => {
            if (state.warnings?.length) setWarnings(state.warnings);
            else back();
          }}
          footer={(pending) => (
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
              <Button variant="destructive-outline" size="lg" type="button" onClick={() => setAsking(true)}>
                Borrar movimiento
              </Button>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button variant="outline" size="lg" type="button" onClick={back}>
                  Cancelar
                </Button>
                <Button size="lg" type="submit" disabled={pending}>
                  {pending ? 'Guardando…' : 'Guardar cambios'}
                </Button>
              </div>
            </div>
          )}
        />
      </Card>
      {asking && <DeleteDialog entryId={entryId} onCancel={() => setAsking(false)} onDeleted={back} />}
    </>
  );
}
