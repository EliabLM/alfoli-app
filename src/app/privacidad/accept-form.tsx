'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { acceptPrivacyNoticeAction } from './actions';

export function AcceptForm() {
  const [checked, setChecked] = useState(false);

  return (
    <form action={acceptPrivacyNoticeAction} className="mt-8 space-y-4">
      <label className="flex min-h-11 items-start gap-3 text-base">
        <Checkbox checked={checked} onChange={(event) => setChecked(event.target.checked)} className="mt-0.5" />
        <span>Entiendo y acepto que la iglesia es la responsable de los datos de sus miembros.</span>
      </label>
      <Button type="submit" size="lg" disabled={!checked} className="w-full sm:w-auto">
        Aceptar y continuar
      </Button>
    </form>
  );
}
