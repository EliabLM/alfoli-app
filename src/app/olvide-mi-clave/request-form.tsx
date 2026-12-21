'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { AccessFrame } from '@/components/access-frame';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RESET_REQUESTED } from '@/domain/password-reset';
import { useHydrated } from '@/lib/use-hydrated';
import type { FormState } from '../(app)/form-state';
import { orOffline } from '../(app)/or-offline';
import { useFormAction } from '../(app)/use-form-action';

export type RequestFormProps = { action: (state: FormState, form: FormData) => Promise<FormState> };

const OFFLINE = 'No pudimos enviar el pedido. Revise la conexión e intente de nuevo.';
const NO_ANSWER = 'El servidor no respondió a tiempo. Si el correo tiene cuenta, el enlace puede ir en camino: espere unos minutos antes de pedir otro.';

function BackToSignIn() {
  return (
    <Link href="/login" className="mt-6 self-center text-sm text-muted-foreground underline underline-offset-2">
      Volver al ingreso
    </Link>
  );
}

export function RequestForm({ action }: RequestFormProps) {
  const hydrated = useHydrated();
  const [answered, submit, pending] = useFormAction(orOffline(action, OFFLINE, NO_ANSWER), { form: 'password-reset-request' });
  const [email, setEmail] = useState('');

  if (answered.done > 0) {
    return (
      <AccessFrame title="Revise su correo">
        <Alert role="status" className="mt-6">
          {RESET_REQUESTED}
        </Alert>
        <p className="mt-4 text-sm text-muted-foreground">
          El enlace sirve una sola vez y vence en una hora. Si no llega, revise el correo no deseado o pida otro.
        </p>
        <BackToSignIn />
      </AccessFrame>
    );
  }

  const emailError = answered.fields?.email;

  return (
    <AccessFrame title="¿Olvidó su clave?" text="Escriba el correo con que entra a Alfolí. Le enviaremos un enlace para poner una clave nueva.">
      <form action={submit} method="post" noValidate className="mt-6 space-y-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="email">Correo</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="correo@ejemplo.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={emailError ? true : undefined}
          />
          {emailError && (
            <span role="alert" className="text-[13px] leading-[18px] text-destructive">
              {emailError}
            </span>
          )}
        </div>
        {!emailError && <FormError error={answered.error} />}
        <Button type="submit" size="lg" disabled={!hydrated || pending} aria-busy={pending || undefined} className="w-full">
          {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
          {pending ? 'Enviando…' : 'Enviar el enlace'}
        </Button>
      </form>
      <BackToSignIn />
    </AccessFrame>
  );
}
