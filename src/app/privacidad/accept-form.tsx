'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FormError } from '@/components/ui/form-error';
import { INITIAL_FORM_STATE } from '../(app)/form-state';
import { orOffline } from '../(app)/or-offline';
import { useFormAction } from '../(app)/use-form-action';
import { acceptPrivacyNoticeAction } from './actions';

const accept = orOffline(async () => {
  await acceptPrivacyNoticeAction();
  return INITIAL_FORM_STATE;
});

export function AcceptForm() {
  const [checked, setChecked] = useState(false);
  const [state, action] = useFormAction(accept, { form: 'privacy-accept' });

  return (
    <form action={action} className="mt-8 space-y-4">
      <label className="flex min-h-11 items-start gap-3 text-base">
        <Checkbox defaultChecked={checked} onChange={(event) => setChecked(event.target.checked)} className="mt-0.5" />
        <span>Entiendo y acepto que la iglesia es la responsable de los datos de sus miembros.</span>
      </label>
      <FormError error={state.error} />
      <Button type="submit" size="lg" disabled={!checked} className="w-full sm:w-auto">
        Aceptar y continuar
      </Button>
    </form>
  );
}
