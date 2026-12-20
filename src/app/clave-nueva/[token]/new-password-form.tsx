'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AccessFrame } from '@/components/access-frame';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useHydrated } from '@/lib/use-hydrated';
import type { FormState } from '../../(app)/form-state';
import { orOffline } from '../../(app)/or-offline';
import { useFormAction } from '../../(app)/use-form-action';
import { UnusableLink } from '../unusable-link';

export type NewPasswordFormProps = { token: string; action: (state: FormState, form: FormData) => Promise<FormState> };

const OFFLINE = 'No se guardó la clave. Revise la conexión e intente de nuevo.';
const NO_ANSWER = 'El servidor no respondió a tiempo. La clave pudo quedar cambiada: intente entrar con la nueva antes de repetir.';

type Values = { next: string; repeated: string };

function PasswordField({
  id,
  label,
  value,
  error,
  onChange,
}: {
  id: keyof Values;
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={id}
        type="password"
        autoComplete="new-password"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
      />
      {error && (
        <span role="alert" className="text-[13px] leading-[18px] text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}

export function NewPasswordForm({ token, action }: NewPasswordFormProps) {
  const hydrated = useHydrated();
  const [answered, submit, pending] = useFormAction(orOffline(action, OFFLINE, NO_ANSWER), { form: 'password-reset' });
  const [values, setValues] = useState<Values>({ next: '', repeated: '' });

  const fields = answered.fields ?? {};
  if (fields.link === 'unusable') return <UnusableLink />;
  const set = (key: keyof Values) => (value: string) => setValues((current) => ({ ...current, [key]: value }));
  const fieldErrors = Boolean(fields.next || fields.repeated);

  return (
    <AccessFrame title="Ponga una clave nueva" text="Entre 8 y 128 caracteres. Al guardarla se cierran todas sus sesiones abiertas.">
      <form action={submit} method="post" noValidate className="mt-6 space-y-4">
        <input type="hidden" name="token" value={token} />
        <PasswordField id="next" label="Clave nueva" value={values.next} error={fields.next} onChange={set('next')} />
        <PasswordField id="repeated" label="Repita la clave nueva" value={values.repeated} error={fields.repeated} onChange={set('repeated')} />
        {!fieldErrors && <FormError error={answered.error} />}
        <Button type="submit" size="lg" disabled={!hydrated || pending} aria-busy={pending || undefined} className="w-full">
          {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
          {pending ? 'Guardando…' : 'Guardar la clave'}
        </Button>
      </form>
    </AccessFrame>
  );
}
