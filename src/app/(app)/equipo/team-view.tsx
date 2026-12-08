'use client';

import { useActionState, useEffect, useState } from 'react';
import { Check, Copy, Loader2, Mail, Plus } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { INITIAL_FORM_STATE, type FormState } from '../form-state';

type Action = (state: FormState, form: FormData) => Promise<FormState>;
export type TeamActions = { invite: Action; resend: Action };

/** A person of the church or an invitation nobody has accepted yet (`name` is null: they have not given it). */
export type TeamRow = {
  key: string;
  name: string | null;
  email: string;
  initials: string;
  role: string;
  isMe: boolean;
  status: 'Activo' | 'Pendiente' | 'Venció';
  since: string;
  invitationId: string | null;
};

const STATUS_VARIANT = { Activo: 'reconciled', Pendiente: 'pending', Venció: 'negative' } as const;

function Avatar({ row }: { row: TeamRow }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-10 flex-none items-center justify-center rounded-full text-sm font-bold md:size-8 md:text-xs',
        row.invitationId ? 'border-[1.5px] border-dashed border-muted-foreground text-muted-foreground' : 'bg-accent text-accent-foreground',
      )}
    >
      {row.initials}
    </span>
  );
}

const displayName = (row: TeamRow) => (row.name ? `${row.name}${row.isMe ? ' (usted)' : ''}` : 'Invitación pendiente');

/** The invitation is ready: there is no mail server in v1, so the treasurer copies the link and sends it. */
function LinkSheet({ link, email, onClose }: { link: string; email: string | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}${link}`;

  async function copy() {
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopied(true);
  }

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="md:inset-auto md:top-1/2 md:left-1/2 md:h-auto md:max-h-[90dvh] md:w-[480px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-xl">
        <SheetHeader>
          <SheetTitle>Invitación lista</SheetTitle>
        </SheetHeader>
        <SheetDescription>Copie el enlace y envíeselo al pastor.</SheetDescription>
        <div className="flex flex-col gap-4 p-4 md:px-6">
          <p className="text-sm leading-normal">
            {email ? (
              <>
                Envíele este enlace a <strong className="break-all">{email}</strong> por correo o por mensaje. Sirve por 7 días y
                funciona una sola vez.
              </>
            ) : (
              'Envíele este enlace al pastor por correo o por mensaje. Sirve por 7 días y funciona una sola vez.'
            )}
          </p>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Enlace de la invitación
            <Input readOnly value={url} onFocus={(event) => event.currentTarget.select()} className="h-12 md:h-11" />
          </label>
          <Button type="button" size="lg" onClick={copy}>
            {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {copied ? 'Enlace copiado' : 'Copiar enlace'}
          </Button>
          <Button type="button" variant="outline" size="lg" onClick={onClose}>
            Listo
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

const NEXT_STEPS = [
  'Usted recibe un enlace para enviarle. Sirve por 7 días.',
  'El pastor abre el enlace, pone su nombre y crea su clave.',
  'Entra y ve todas las cifras, sin poder cambiar nada.',
];

function InviteSheet({ action, onClose, onDone }: { action: Action; onClose: () => void; onDone: (link: string, email: string) => void }) {
  const [state, submit, pending] = useActionState(action, INITIAL_FORM_STATE);
  const [email, setEmail] = useState('');
  useEffect(() => {
    if (state.done && state.link) onDone(state.link, email.trim().toLowerCase());
    // Only a new `done` counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="md:inset-auto md:top-1/2 md:left-1/2 md:h-auto md:max-h-[90dvh] md:w-[480px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-xl">
        <SheetHeader>
          <SheetTitle>Invitar a un pastor</SheetTitle>
        </SheetHeader>
        <SheetDescription>Escriba el correo del pastor para crear su invitación.</SheetDescription>
        <form action={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 md:px-6">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Correo del pastor
              <Input
                name="email"
                type="email"
                inputMode="email"
                autoComplete="off"
                autoFocus
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="nombre@correo.com"
                aria-invalid={state.error ? true : undefined}
                aria-describedby={state.error ? 'invite-error' : undefined}
                className="h-12 md:h-11"
              />
              {state.error && (
                <span id="invite-error" role="alert" className="text-[13px] font-normal text-destructive">
                  {state.error}
                </span>
              )}
            </label>
            <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-background p-3.5">
              <b className="text-[15px]">Qué pasa después</b>
              {NEXT_STEPS.map((step, index) => (
                <div key={step} className="flex gap-2.5 text-sm leading-[1.45]">
                  <span className="flex size-[22px] flex-none items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-foreground">
                    {index + 1}
                  </span>
                  <span>{step}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="border-t border-border p-4 md:px-6">
            <Button type="submit" size="lg" disabled={pending} className="w-full">
              {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
              {pending ? 'Creando…' : 'Crear invitación'}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}

/** "Enviar otra vez": a new link for an invitation that is waiting or expired. */
function ResendButton({ invitationId, action, onDone, className }: { invitationId: string; action: Action; onDone: (link: string, email: null) => void; className?: string }) {
  const [state, submit, pending] = useActionState(action, INITIAL_FORM_STATE);
  useEffect(() => {
    if (state.done && state.link) onDone(state.link, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.done]);
  return (
    <form action={submit} className={cn('flex flex-col gap-2', className)}>
      <input type="hidden" name="invitationId" value={invitationId} />
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
        Enviar otra vez
      </Button>
      <FormError error={state.error} />
    </form>
  );
}

export function TeamView({ rows, canWrite, actions }: { rows: TeamRow[]; canWrite: boolean; actions: TeamActions }) {
  const [inviting, setInviting] = useState(false);
  const [issued, setIssued] = useState<{ link: string; email: string | null } | null>(null);
  const showLink = (link: string, email: string | null) => {
    setInviting(false);
    setIssued({ link, email });
  };

  return (
    <>
      {!canWrite && (
        <Alert variant="info">Usted consulta. Los cambios los hace el tesorero.</Alert>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex max-w-[640px] flex-col gap-1">
          <h1 className="font-serif text-[28px] leading-tight font-semibold md:text-[32px]">Equipo</h1>
          <p className="text-sm leading-normal text-muted-foreground">
            Los pastores ven el libro, las actas y la bitácora con todo el detalle, pero no pueden registrar, editar ni anular.
          </p>
        </div>
        {canWrite && (
          <Button type="button" onClick={() => setInviting(true)} className="hidden md:inline-flex">
            <Plus aria-hidden="true" />
            Invitar a un pastor
          </Button>
        )}
      </div>

      {/* Phone: a card with a row per person. */}
      <Card asChild className="divide-y divide-secondary px-3.5 md:hidden">
        <ul>
        {rows.map((row) => (
          <li key={row.key} className="flex flex-col gap-2.5 py-3.5">
            <div className="flex items-center gap-3">
              <Avatar row={row} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <b className="text-[15px] break-words">{displayName(row)}</b>
                <span className="truncate text-[13px] text-muted-foreground">
                  {row.name || !row.invitationId ? `${row.role} · ` : ''}
                  {row.email}
                </span>
                <span className="text-xs text-muted-foreground">{row.since}</span>
              </div>
              <Badge variant={STATUS_VARIANT[row.status]}>{row.status}</Badge>
            </div>
            {canWrite && row.invitationId && (
              <ResendButton invitationId={row.invitationId} action={actions.resend} onDone={showLink} className="pl-[52px]" />
            )}
          </li>
        ))}
        </ul>
      </Card>

      {/* Laptop: a table. */}
      <Card className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs font-semibold tracking-wider text-muted-foreground">
              <th scope="col" className="px-4 py-2.5">PERSONA</th>
              <th scope="col" className="px-4 py-2.5">CORREO</th>
              <th scope="col" className="px-4 py-2.5">ROL</th>
              <th scope="col" className="px-4 py-2.5">ESTADO</th>
              {canWrite && (
                <th scope="col" className="px-4 py-2.5 text-right">
                  ACCIONES
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-b border-border last:border-b-0">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <Avatar row={row} />
                    <b className="font-semibold">{displayName(row)}</b>
                  </div>
                </td>
                <td className="px-4 py-3 text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    {row.invitationId && <Mail aria-hidden="true" className="size-4" />}
                    {row.email}
                  </span>
                </td>
                <td className="px-4 py-3">{row.role}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-col items-start gap-0.5">
                    <Badge variant={STATUS_VARIANT[row.status]}>{row.status}</Badge>
                    <span className="text-xs text-muted-foreground">{row.since}</span>
                  </div>
                </td>
                {canWrite && (
                  <td className="px-4 py-3 text-right">
                    {row.invitationId && (
                      <ResendButton invitationId={row.invitationId} action={actions.resend} onDone={showLink} className="items-end" />
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {canWrite && (
        <div className="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-10 md:hidden">
          <Button type="button" size="lg" onClick={() => setInviting(true)} className="w-full shadow-[var(--shadow)]">
            <Plus aria-hidden="true" />
            Invitar a un pastor
          </Button>
        </div>
      )}

      {inviting && <InviteSheet action={actions.invite} onClose={() => setInviting(false)} onDone={showLink} />}
      {issued && <LinkSheet link={issued.link} email={issued.email} onClose={() => setIssued(null)} />}
    </>
  );
}
