'use client';

import { useState, useTransition } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { isSameUserName, planUserName } from '@/domain/user-name';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { NameAnswer } from './actions';

/**
 * The change of name (Design, "Nombre"): a card beside the data on a laptop,
 * the whole screen on a phone, whose title is already in the header.
 */
export function NameForm({
  name,
  action,
  onSaved,
}: {
  name: string;
  action: (name: string) => Promise<NameAnswer>;
  onSaved: () => void;
}) {
  const [saved, setSaved] = useState(name);
  // Controlled field: a rejection must not wipe what was typed.
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string>();
  const [offline, setOffline] = useState(false);
  const [pending, start] = useTransition();

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const plan = planUserName(value);
    setError(plan.ok ? undefined : plan.errors[0]);
    if (!plan.ok) return;
    setOffline(false);
    start(async () => {
      try {
        const answer = await action(value);
        if (!answer.ok) return setError(answer.errors[0]);
        setSaved(answer.name);
        setValue(answer.name);
        onSaved();
      } catch (failure) {
        // A redirect of the server (the session ended) is not a failure to save.
        unstable_rethrow(failure);
        setOffline(true);
      }
    });
  };

  return (
    <form
      method="post"
      noValidate
      onSubmit={save}
      aria-label="Nombre"
      className="flex flex-col gap-3.5 md:rounded-2xl md:border md:border-border md:bg-card md:p-5"
    >
      <h2 className="hidden text-xl font-semibold md:block">Nombre</h2>
      {offline && (
        <Alert variant="destructive" role="alert">
          No se guardó. Revise la conexión e intente de nuevo.
        </Alert>
      )}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="profile-name">Su nombre</Label>
        <Input
          id="profile-name"
          autoComplete="name"
          value={value}
          disabled={pending}
          aria-invalid={error ? true : undefined}
          aria-describedby="profile-name-note"
          onChange={(event) => {
            setValue(event.target.value);
            setError(undefined);
          }}
        />
        {error ? (
          <span id="profile-name-note" role="alert" className="text-[13px] text-destructive">
            {error}
          </span>
        ) : (
          <span id="profile-name-note" className="text-[13px] text-muted-foreground">
            Solo letras, espacios, guion y apóstrofo. De 2 a 80 caracteres.
          </span>
        )}
      </div>
      <p className="text-[13px] text-muted-foreground md:hidden">Así aparece en el libro, en la bitácora y en las actas nuevas.</p>
      <Button
        type="submit"
        size="lg"
        disabled={pending || isSameUserName(saved, value)}
        className="w-full md:w-auto md:self-start"
      >
        {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
        {pending ? 'Guardando…' : 'Guardar nombre'}
      </Button>
    </form>
  );
}
