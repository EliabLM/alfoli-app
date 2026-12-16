'use client';

import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function TitleFields({
  initial,
  error,
  pending,
  submit,
  submitting,
  onCancel,
}: {
  initial: string;
  error: string | null;
  pending: boolean;
  submit: string;
  submitting: string;
  onCancel: () => void;
}) {
  const id = useId();
  const [title, setTitle] = useState(initial);
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-title`}>Título</Label>
        <Input
          id={`${id}-title`}
          name="title"
          autoComplete="off"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onFocus={(event) => event.target.select()}
          readOnly={pending}
          aria-describedby={`${id}-hint`}
        />
        <p id={`${id}-hint`} className="text-[13px] text-muted-foreground">
          Hasta 80 caracteres. Si lo deja en blanco, queda el de la quincena.
        </p>
      </div>
      <FormError error={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="lg" disabled={pending} className="flex-1 basis-36">
          {pending ? submitting : submit}
        </Button>
        <Button type="button" variant="outline" size="lg" disabled={pending} onClick={onCancel} className="flex-1 basis-36">
          Cancelar
        </Button>
      </div>
    </div>
  );
}
