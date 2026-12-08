'use client';

import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useSyncExternalStore, type FormEvent } from 'react';
import { authClient } from '@/lib/auth-client';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const MISMATCH = 'El correo o la clave no coinciden. Revíselos e intente de nuevo.';

const subscribe = () => () => {};

/** False in the HTML of the server and while it hydrates; true once the handlers are attached. */
function useHydrated() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const hydrated = useHydrated();

  // Either of the two may be the wrong one: both fields get the red border.
  const invalid = error === MISMATCH || undefined;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    const { error } = await authClient.signIn.email({
      email: String(form.get('email')).trim(),
      password: String(form.get('password')),
    });
    if (error) {
      setPending(false);
      setError(
        error.status === 429
          ? 'Demasiados intentos. Espere un momento y vuelva a intentar.'
          : MISMATCH,
      );
      return;
    }
    router.replace('/');
    router.refresh();
  }

  return (
    // Until it hydrates the browser would submit it on its own, by GET and with the clave
    // in the URL: the button stays off (Enter included) and the method is POST regardless.
    <form method="post" onSubmit={onSubmit} className="mt-8 space-y-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">Correo</Label>
        <Input id="email" name="email" type="email" autoComplete="email" placeholder="correo@ejemplo.com" aria-invalid={invalid} required />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="password">Clave</Label>
        <Input id="password" name="password" type="password" autoComplete="current-password" placeholder="********" aria-invalid={invalid} required />
      </div>
      <FormError error={error} />
      <Button type="submit" size="lg" disabled={!hydrated || pending} className="w-full">
        {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
        {pending ? 'Entrando…' : 'Entrar'}
      </Button>
    </form>
  );
}
