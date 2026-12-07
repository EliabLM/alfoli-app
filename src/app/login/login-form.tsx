'use client';

import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { authClient } from '@/lib/auth-client';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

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
          : 'Correo o clave incorrectos. Revíselos e intente de nuevo.',
      );
      return;
    }
    router.replace('/');
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="mt-8 space-y-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">Correo</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="password">Clave</Label>
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      <FormError error={error} />
      <Button type="submit" size="lg" disabled={pending} className="w-full">
        {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
        {pending ? 'Entrando…' : 'Entrar'}
      </Button>
    </form>
  );
}
