'use client';

import { useActionState, useState } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useHydrated } from '@/lib/use-hydrated';
import { INITIAL_FORM_STATE, type FormState } from '../../(app)/form-state';
import { orOffline } from '../../(app)/or-offline';
import { useFormAction } from '../../(app)/use-form-action';

export function AcceptForm({
  email,
  action,
}: {
  email: string;
  action: (state: FormState, form: FormData) => Promise<FormState>;
}) {
  const hydrated = useHydrated();
  const [early, submitEarly] = useActionState(action, INITIAL_FORM_STATE);
  const [answered, submit, pending] = useFormAction(
    orOffline(action, 'No pudimos crear su clave. Revise la conexión e intente de nuevo.'),
    { form: 'invitation-accept' },
  );
  const state = answered === INITIAL_FORM_STATE ? early : answered;
  const [shown, setShown] = useState(false);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');

  return (
    <form action={hydrated ? submit : submitEarly} noValidate className="mt-6 space-y-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">Correo</Label>
        <Input id="email" value={email} readOnly className="bg-muted text-muted-foreground" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="name">Su nombre</Label>
        <Input id="name" name="name" autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="password">Cree una clave</Label>
        <div className="relative">
          <Input
            id="password"
            name="password"
            type={shown ? 'text' : 'password'}
            autoComplete="new-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="pr-12"
          />
          <button
            type="button"
            aria-label={shown ? 'Ocultar la clave' : 'Mostrar la clave'}
            onClick={() => setShown(!shown)}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-lg text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
          >
            {shown ? <EyeOff aria-hidden="true" className="size-5" /> : <Eye aria-hidden="true" className="size-5" />}
          </button>
        </div>
        <span className="text-[13px] text-muted-foreground">Mínimo 8 caracteres.</span>
      </div>
      <FormError error={state.error} />
      <Button type="submit" size="lg" disabled={pending} className="w-full">
        {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
        {pending ? 'Entrando…' : 'Crear clave y entrar'}
      </Button>
    </form>
  );
}
