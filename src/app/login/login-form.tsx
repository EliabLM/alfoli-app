'use client';

import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { authClient } from '@/lib/auth-client';
import { useHydrated } from '@/lib/use-hydrated';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { withdrawalNoticeAction } from './actions';

const UNREACHABLE = 'No pudimos entrar. Revise la conexión e intente de nuevo.';
const MISMATCH = 'El correo o la clave no coinciden. Revíselos e intente de nuevo.';

export function LoginForm({ notice: given }: { notice?: string } = {}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [changed, setChanged] = useState(given ?? null);
  const hydrated = useHydrated();

  const invalid = error === MISMATCH || undefined;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    setNotice(null);
    setChanged(null);
    const answer = await authClient.signIn
      .email({ email: String(form.get('email')).trim(), password: String(form.get('password')) })
      .catch(() => null);
    if (!answer) {
      setPending(false);
      setError(UNREACHABLE);
      return;
    }
    const { error } = answer;
    if (error) {
      setPending(false);
      setError(
        error.status === 429
          ? 'Demasiados intentos. Espere un momento y vuelva a intentar.'
          : MISMATCH,
      );
      return;
    }
    const withdrawn = await withdrawalNoticeAction().catch(() => null);
    if (withdrawn) {
      await authClient.signOut().catch(() => null);
      setPending(false);
      setNotice(withdrawn);
      return;
    }
    router.replace('/');
    router.refresh();
  }

  return (
    <form method="post" onSubmit={onSubmit} className="mt-8 space-y-4">
      {changed && <Alert role="status">{changed}</Alert>}
      {notice && <Alert role="alert">{notice}</Alert>}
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
