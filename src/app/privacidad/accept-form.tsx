'use client';

import { useState } from 'react';
import { acceptPrivacyNoticeAction } from './actions';

export function AcceptForm() {
  const [checked, setChecked] = useState(false);

  return (
    <form action={acceptPrivacyNoticeAction} className="mt-8 space-y-4">
      <label className="flex items-start gap-3 text-base">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => setChecked(event.target.checked)}
          className="mt-1 size-5 shrink-0 accent-emerald-800"
        />
        <span>Entiendo y acepto que la iglesia es la responsable de los datos de sus miembros.</span>
      </label>
      <button
        type="submit"
        disabled={!checked}
        className="w-full rounded-lg bg-emerald-800 px-4 py-2.5 text-base font-medium text-white hover:bg-emerald-900 disabled:opacity-60 sm:w-auto"
      >
        Aceptar y continuar
      </button>
    </form>
  );
}
