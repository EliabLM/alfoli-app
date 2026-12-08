'use client';

import { useState, useTransition } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { planPasswordChange, type PasswordChange, type PasswordErrors } from '@/domain/password';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { PasswordAnswer } from './actions';

const EMPTY: PasswordChange = { current: '', next: '', repeated: '' };

const FIELDS: { name: keyof PasswordChange; label: string; autoComplete: string; help?: string }[] = [
  { name: 'current', label: 'Clave actual', autoComplete: 'current-password' },
  { name: 'next', label: 'Clave nueva', autoComplete: 'new-password', help: 'De 8 a 128 caracteres.' },
  { name: 'repeated', label: 'Repita la clave nueva', autoComplete: 'new-password' },
];

/**
 * The change of password (Design, "Clave"): a card beside the data on a laptop,
 * the whole screen on a phone, whose title is already in the header.
 */
export function PasswordForm({
  action,
  onSaved,
}: {
  action: (input: PasswordChange) => Promise<PasswordAnswer>;
  onSaved: () => void;
}) {
  // Controlled fields: a rejection must not wipe what was typed.
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<PasswordErrors>({});
  const [offline, setOffline] = useState(false);
  const [pending, start] = useTransition();
  const empty = Object.values(values).every((value) => value === '');

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const plan = planPasswordChange(values);
    setErrors(plan.ok ? {} : plan.errors);
    if (!plan.ok) return;
    setOffline(false);
    start(async () => {
      try {
        const answer = await action(values);
        if (!answer.ok) return setErrors(answer.errors);
        setValues(EMPTY);
        onSaved();
      } catch (error) {
        // A redirect of the server (the session ended) is not a failure to save.
        unstable_rethrow(error);
        setOffline(true);
      }
    });
  };

  return (
    // `method="post"`: before the page hydrates, a submit must never put the clave in the URL.
    <form
      method="post"
      noValidate
      onSubmit={save}
      aria-label="Clave"
      className="flex flex-col gap-3.5 md:rounded-2xl md:border md:border-border md:bg-card md:p-5"
    >
      <h2 className="hidden text-xl font-semibold md:block">Clave</h2>
      {offline && (
        <Alert variant="destructive" role="alert">
          No se guardó. Revise la conexión e intente de nuevo.
        </Alert>
      )}
      {FIELDS.map(({ name, label, autoComplete, help }) => (
        <div key={name} className="flex flex-col gap-1.5">
          <Label htmlFor={`password-${name}`}>{label}</Label>
          <Input
            id={`password-${name}`}
            type="password"
            autoComplete={autoComplete}
            value={values[name]}
            disabled={pending}
            aria-invalid={errors[name] ? true : undefined}
            aria-describedby={errors[name] || help ? `password-${name}-note` : undefined}
            onChange={(event) => {
              setValues({ ...values, [name]: event.target.value });
              setErrors({ ...errors, [name]: undefined });
            }}
          />
          {errors[name] ? (
            <span id={`password-${name}-note`} role="alert" className="text-[13px] text-destructive">
              {errors[name]}
            </span>
          ) : (
            help && (
              <span id={`password-${name}-note`} className="text-[13px] text-muted-foreground">
                {help}
              </span>
            )
          )}
        </div>
      ))}
      <p className="text-[13px] text-muted-foreground">
        Al cambiarla se cierra su sesión en los otros equipos. En este sigue abierta.
      </p>
      <Button type="submit" size="lg" disabled={pending || empty} className="w-full md:w-auto md:self-start">
        {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
        {pending ? 'Guardando…' : 'Cambiar clave'}
      </Button>
    </form>
  );
}
