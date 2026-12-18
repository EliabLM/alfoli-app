'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { ChurchDetailsInput } from '@/domain/church-details';
import { lacksContact } from '@/domain/church-details';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Toast } from '@/components/ui/toast';
import type { FormState } from '../form-state';
import { orOffline } from '../or-offline';
import { useFormAction } from '../use-form-action';
import { useOnAccepted } from '../use-on-answer';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export type ChurchDetailsViewProps = {
  details: ChurchDetailsInput;
  activeSince: string;
  canWrite: boolean;
  save: Action;
};

type Field = { name: keyof ChurchDetailsInput; label: string; help?: string; optional?: boolean; type?: string; autoComplete?: string; empty?: string };

const FIELDS: Field[] = [
  { name: 'name', label: 'Nombre de la iglesia', autoComplete: 'organization' },
  {
    name: 'nit',
    label: 'NIT',
    optional: true,
    help: 'Déjelo vacío si la iglesia no tiene personería jurídica.',
    empty: 'Sin NIT',
  },
  { name: 'city', label: 'Ciudad' },
  { name: 'address', label: 'Dirección', autoComplete: 'street-address' },
  { name: 'phone', label: 'Teléfono', type: 'tel', autoComplete: 'tel' },
  { name: 'email', label: 'Correo', type: 'email', autoComplete: 'email' },
  {
    name: 'representative',
    label: 'Representante legal o pastor responsable',
    help: 'Si la iglesia no tiene personería jurídica, el pastor que la dirige.',
  },
  {
    name: 'contact',
    label: 'Contacto para consultas y reclamos',
    optional: true,
    help: 'Correo o teléfono donde los miembros preguntan por sus datos. Sale en la leyenda del sobre y en el aviso de la iglesia.',
    empty: 'Sin contacto',
  },
];

function StatusCard({ activeSince }: { activeSince: string }) {
  return (
    <Card asChild className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3.5">
      <section aria-label="Estado">
        <Badge variant="reconciled">Activa</Badge>
        <span className="text-sm text-muted-foreground">desde el {activeSince}</span>
      </section>
    </Card>
  );
}

const MISSING_CONTACT =
  'Falta el contacto para consultas y reclamos. Sin él, la leyenda del sobre y el aviso de la iglesia no dicen a quién acudir.';

function ReadOnly({ details }: { details: ChurchDetailsInput }) {
  return (
    <Card asChild className="overflow-hidden">
      <section aria-label="Datos">
        <dl className="divide-y divide-border">
          {FIELDS.map((field) => (
            <div key={field.name} className="flex flex-col gap-0.5 px-4 py-3">
              <dt className="text-[13px] text-muted-foreground">{field.label}</dt>
              <dd className="text-base font-semibold [overflow-wrap:anywhere]">{details[field.name] || field.empty || 'Sin dato'}</dd>
            </div>
          ))}
        </dl>
      </section>
    </Card>
  );
}

function Editable({ details, save }: { details: ChurchDetailsInput; save: Action }) {
  const [state, submit, pending] = useFormAction(
    orOffline(save, 'No se guardaron los datos. Revise la conexión e intente de nuevo.'),
    { form: 'church-details' },
  );
  const [saved, setSaved] = useState(false);
  useOnAccepted(state, () => setSaved(true));

  return (
    <form action={submit} noValidate onChange={() => setSaved(false)} className="flex flex-col gap-4">
      <Card className="grid gap-4 p-4 md:grid-cols-2">
        {FIELDS.map((field) => (
          <div
            key={field.name}
            className={`flex flex-col gap-1.5 ${field.name === 'contact' || field.name === 'representative' ? 'md:col-span-2' : ''}`}
          >
            <label htmlFor={`church-${field.name}`} className="text-sm font-medium">
              {field.label}
              {field.optional && <span className="font-normal text-muted-foreground"> (opcional)</span>}
            </label>
            <Input
              id={`church-${field.name}`}
              name={field.name}
              type={field.type}
              autoComplete={field.autoComplete ?? 'off'}
              defaultValue={details[field.name]}
              maxLength={200}
              aria-describedby={field.help ? `church-${field.name}-help` : undefined}
              className="h-12 md:h-11"
            />
            {field.help && (
              <span id={`church-${field.name}-help`} className="text-[13px] text-muted-foreground">
                {field.help}
              </span>
            )}
          </div>
        ))}
      </Card>
      <FormError error={state.error} />
      <Button type="submit" size="lg" disabled={pending} className="w-full md:w-auto md:self-start">
        {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
        {pending ? 'Guardando…' : 'Guardar cambios'}
      </Button>
      <p className="text-[13px] text-muted-foreground">
        Cada cambio queda en la bitácora. Los avisos de la iglesia y la leyenda del sobre usan estos datos.
      </p>
      {saved && <Toast onClose={() => setSaved(false)}>Se guardaron los datos de la iglesia.</Toast>}
    </form>
  );
}

export function ChurchDetailsView({ details, activeSince, canWrite, save }: ChurchDetailsViewProps) {
  return (
    <>
      <header className="flex max-w-[640px] flex-col gap-1">
        <h1 className="font-serif text-[28px] leading-tight font-semibold md:text-[32px]">Datos de la iglesia</h1>
        <p className="text-sm leading-normal text-muted-foreground">Los usan los avisos de privacidad de la iglesia y la leyenda del sobre.</p>
      </header>
      {!canWrite && <Alert variant="info">Usted consulta los datos de la iglesia. Los cambia la tesorera.</Alert>}
      <StatusCard activeSince={activeSince} />
      {lacksContact(details) && <Alert variant="warning">{MISSING_CONTACT}</Alert>}
      {canWrite ? <Editable details={details} save={save} /> : <ReadOnly details={details} />}
    </>
  );
}
