'use client';

import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { INITIAL_FORM_STATE } from '../../../form-state';
import { reverseEntryAction } from '../../actions';

/**
 * The reason of the reversal. The text is kept if the service refuses it.
 * `returnTo` is the book it came from: the Libro, or that of a set-aside fund.
 */
export function ReversalForm({ entryId, returnTo }: { entryId: string; returnTo: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(reverseEntryAction, INITIAL_FORM_STATE);
  const [reason, setReason] = useState('');
  const back = () => router.push(returnTo);
  useEffect(() => {
    if (state.done) router.push(returnTo);
  }, [state.done, router, returnTo]);

  return (
    <Card className="p-4 sm:p-5">
      <form action={action} className="flex flex-col gap-4">
        <input type="hidden" name="entryId" value={entryId} />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="reason">Motivo</Label>
          <Textarea
            id="reason"
            name="reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            aria-describedby="reason-help"
          />
          <span id="reason-help" className="text-[13px] text-muted-foreground">
            Lo ven los pastores en el libro y queda en la bitácora.
          </span>
        </div>
        {state.error && (
          <Alert variant="destructive" role="alert">
            {state.error}
          </Alert>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" size="lg" type="button" onClick={back}>
            Cancelar
          </Button>
          <Button variant="destructive" size="lg" type="submit" disabled={pending || state.done > 0}>
            {pending ? 'Guardando…' : 'Anular movimiento'}
          </Button>
        </div>
      </form>
    </Card>
  );
}
