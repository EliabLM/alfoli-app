'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, X } from 'lucide-react';
import { withInstallStep, type FirstStepKey, type FirstSteps } from '@/domain/first-steps';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { SavedToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import type { FormState } from '../form-state';
import { orOffline } from '../or-offline';
import { useInstalled } from '../offline/install-state';
import { useOnAccepted } from '../use-on-answer';
import { useFormAction } from '../use-form-action';
import { InstallSheet } from './install-sheet';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export type FirstStepsCardProps = { view: FirstSteps | null; enabled: ReadonlySet<string>; close: Action };

type StepText = { title: string; detail: string; action: string; href?: string; flag?: string };

const STEP_TEXT: Record<FirstStepKey, StepText> = {
  openingBalance: {
    title: 'Registrar el saldo inicial',
    detail: 'Lo que había en cada cuenta el día que empezó.',
    action: 'Cargar saldos',
    href: '/conciliacion',
  },
  pastorInvited: {
    title: 'Invitar a los pastores',
    detail: 'Ellos ven todo, sin poder cambiar nada.',
    action: 'Invitar',
    href: '/equipo',
  },
  churchContact: {
    title: 'Completar el contacto de la iglesia',
    detail: 'A quién acuden los miembros por sus datos.',
    action: 'Completar',
    href: '/iglesia',
    flag: 'church-details',
  },
  legendDownloaded: {
    title: 'Descargar la leyenda del sobre',
    detail: 'Para imprimirla en los sobres o hacer un sello.',
    action: 'Descargar',
    href: '/leyenda',
    flag: 'envelope-legend',
  },
  appInstalled: {
    title: 'Instale Alfolí en el celular',
    detail: 'Así abre en el templo sin señal y guarda lo sin enviar.',
    action: 'Instalar',
  },
};

const NOT_CLOSED = 'No se cerró la guía. Revise la conexión e intente de nuevo.';

export function FirstStepsCard({ view: saved, enabled, close }: FirstStepsCardProps) {
  const installed = useInstalled();
  const view = saved && enabled.has('offline-mode') ? withInstallStep(saved, installed) : saved;
  const [installing, setInstalling] = useState(false);
  const [state, submit, pending] = useFormAction(orOffline(close, NOT_CLOSED), { form: 'first-steps-close' });
  const [justClosed, setJustClosed] = useState(false);
  useOnAccepted(state, () => setJustClosed(true));

  if (justClosed) return <SavedToast onDone={() => setJustClosed(false)}>Cerró la guía. No volverá a aparecer.</SavedToast>;
  if (!view) return null;

  return (
    <section aria-labelledby="first-steps" className="flex flex-col gap-2.5 rounded-2xl border-[1.5px] border-primary bg-card p-4">
      <form action={submit} noValidate className="flex flex-col gap-2.5">
        <div className="flex items-start gap-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 id="first-steps" className="font-serif text-[21px] leading-[26px] font-semibold">
              Primeros pasos
            </h2>
            <span className="text-sm text-muted-foreground">
              {view.doneCount} de {view.total} hechos. Cada uno se marca solo cuando lo hace.
            </span>
          </div>
          <Button
            type="submit"
            variant="ghost"
            size="icon"
            disabled={pending}
            aria-label="Cerrar la guía de primeros pasos"
            className="-mt-2 -mr-2 text-muted-foreground"
          >
            <X aria-hidden="true" />
          </Button>
        </div>
        <div
          role="progressbar"
          aria-label="Avance de los primeros pasos"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={view.percent}
          className="h-1.5 rounded-full bg-muted"
        >
          <div className="h-full rounded-full bg-primary" style={{ width: `${view.percent}%` }} />
        </div>
        {view.allDone && (
          <>
            <p className="text-[15px] leading-[22px]">Listo: su iglesia ya está lista para la primera reunión. Puede cerrar esta guía.</p>
            <Button type="submit" variant="outline" disabled={pending} className="self-start">
              Cerrar la guía
            </Button>
          </>
        )}
        <FormError error={state.error} />
      </form>
      <ol>
        {view.steps.map((step, index) => {
          const text = STEP_TEXT[step.key];
          const linked = !step.done && text.href !== undefined && (!text.flag || enabled.has(text.flag));
          return (
            <li key={step.key} className="flex items-start gap-3 border-t border-border py-3">
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-7 flex-none items-center justify-center rounded-full text-[13px] font-bold',
                  step.done ? 'bg-primary text-primary-foreground' : 'border-[1.5px] border-input text-muted-foreground',
                )}
              >
                {step.done ? <Check className="size-4" /> : index + 1}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className={cn('text-[15px] leading-5 font-semibold', step.done && 'text-muted-foreground line-through')}>{text.title}</span>
                <span className="text-[13px] leading-[18px] text-muted-foreground">{text.detail}</span>
              </div>
              {linked && (
                <Link href={text.href!} className="inline-flex min-h-11 items-center px-2.5 text-sm font-semibold whitespace-nowrap text-primary">
                  {text.action}
                </Link>
              )}
              {!step.done && step.key === 'appInstalled' && (
                <button
                  type="button"
                  onClick={() => setInstalling(true)}
                  className="inline-flex min-h-11 items-center px-2.5 text-sm font-semibold whitespace-nowrap text-primary"
                >
                  {text.action}
                </button>
              )}
              {step.done && <span className="sr-only">Hecho</span>}
            </li>
          );
        })}
      </ol>
      <InstallSheet open={installing} onOpenChange={setInstalling} />
    </section>
  );
}
