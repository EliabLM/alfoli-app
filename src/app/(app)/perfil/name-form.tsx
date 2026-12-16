'use client';

import { useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { isSameUserName, planUserName } from '@/domain/user-name';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NoAnswerError } from '../answer-limit';
import { NO_ANSWER, NOT_SAVED } from '../or-offline';
import { reported } from '../save-reports';
import { useWaiting } from '../use-waiting';
import type { NameAnswer } from './actions';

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
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string>();
  const [unsaved, setUnsaved] = useState<string>();
  const [pending, run] = useWaiting();

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const plan = planUserName(value);
    setError(plan.ok ? undefined : plan.errors[0]);
    if (!plan.ok) return;
    setUnsaved(undefined);
    run(async () => {
      try {
        const answer = await reported('profile-name', () => action(value));
        if (!answer.ok) return setError(answer.errors[0]);
        setSaved(answer.name);
        setValue(answer.name);
        onSaved();
      } catch (failure) {
        unstable_rethrow(failure);
        setUnsaved(failure instanceof NoAnswerError ? NO_ANSWER : NOT_SAVED);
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
      {unsaved && (
        <Alert variant="destructive" role="alert">
          {unsaved}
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
