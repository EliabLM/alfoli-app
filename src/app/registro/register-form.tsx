'use client';

import { useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { BrandMark } from '@/components/brand-mark';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TOO_MANY_ATTEMPTS_MESSAGE } from '@/domain/church-signup';
import {
  LEGAL_TEXT_TYPES,
  LEGAL_TEXT_VERSIONS,
  legalTextTitle,
  renderLegalText,
  type AlfoliContact,
  type LegalTextType,
} from '@/domain/legal-texts';
import { useHydrated } from '@/lib/use-hydrated';
import { cn } from '@/lib/utils';
import type { FormState } from '../(app)/form-state';
import { orOffline } from '../(app)/or-offline';
import { useFormAction } from '../(app)/use-form-action';
import { Reader } from '../privacidad/legal-texts-form';

export type RegisterFormProps = {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  alfoli: AlfoliContact;
};

type Values = {
  churchName: string;
  nit: string;
  city: string;
  address: string;
  phone: string;
  churchEmail: string;
  representative: string;
  name: string;
  email: string;
  password: string;
};

const EMPTY: Values = {
  churchName: '',
  nit: '',
  city: '',
  address: '',
  phone: '',
  churchEmail: '',
  representative: '',
  name: '',
  email: '',
  password: '',
};

const OFFLINE = 'No pudimos registrar la iglesia. Revise la conexión e intente de nuevo.';
const NO_ANSWER =
  'El servidor no respondió a tiempo. Puede que la iglesia ya esté registrada: intente entrar con su correo y su clave antes de registrarla otra vez.';

const CHECK_LABELS: Record<LegalTextType, { text: string; read: string }> = {
  TERMS: {
    text: `Soy tesorero de la iglesia y actúo en nombre de su representante legal o pastor responsable. Acepto, en nombre de la iglesia, los términos de servicio y el contrato de transmisión de datos de Alfolí, versión ${LEGAL_TEXT_VERSIONS.TERMS}.`,
    read: 'Términos y contrato',
  },
  ALFOLI_NOTICE: {
    text: 'Leí el aviso de privacidad de Alfolí y autorizo el tratamiento de mis datos según su política.',
    read: 'Aviso de Alfolí',
  },
  CHURCH_NOTICE: {
    text: 'Acepto el aviso de privacidad y la política de tratamiento de datos en nombre de la iglesia.',
    read: 'Aviso de la iglesia',
  },
};

function Field({
  id,
  label,
  optional,
  help,
  error,
  wide,
  children,
}: {
  id: string;
  label: string;
  optional?: boolean;
  help?: string;
  error?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', wide && 'sm:col-span-2')}>
      <Label htmlFor={id}>
        {label}
        {optional && <span className="font-normal text-muted-foreground"> (opcional)</span>}
      </Label>
      {children}
      {error ? (
        <span role="alert" className="text-[13px] leading-[18px] text-destructive">
          {error}
        </span>
      ) : (
        help && <span className="text-[13px] leading-[18px] text-muted-foreground">{help}</span>
      )}
    </div>
  );
}

function Block({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3.5 rounded-2xl border bg-card p-4">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="mt-1 text-sm leading-5 text-muted-foreground">{text}</p>
      </div>
      <div className="grid gap-3.5 sm:grid-cols-2 sm:gap-x-5">{children}</div>
    </section>
  );
}

export function RegisterForm({ action, alfoli }: RegisterFormProps) {
  const hydrated = useHydrated();
  const [answered, submit, pending] = useFormAction(orOffline(action, OFFLINE, NO_ANSWER), { form: 'church-signup' });
  const [values, setValues] = useState<Values>(EMPTY);
  const [checked, setChecked] = useState<ReadonlySet<LegalTextType>>(new Set());
  const [shown, setShown] = useState(false);
  const [reading, setReading] = useState<LegalTextType | null>(null);
  const [sentEmail, setSentEmail] = useState<string | null>(null);

  const lastAnswer = useRef(answered);
  const round = useRef(0);
  if (lastAnswer.current !== answered) {
    lastAnswer.current = answered;
    round.current += 1;
  }

  const fields = answered.fields ?? {};
  const emailError = fields.email && sentEmail === values.email ? fields.email : undefined;
  const set = (key: keyof Values) => (event: { target: { value: string } }) => setValues((current) => ({ ...current, [key]: event.target.value }));
  const toggle = (type: LegalTextType) =>
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });

  const send = (form: FormData) => {
    setSentEmail(values.email);
    submit(form);
  };

  const readable = (type: LegalTextType) => {
    const text = (value: string) => value.trim() || null;
    const church = {
      name: values.churchName.trim() || 'su iglesia',
      nit: text(values.nit),
      city: text(values.city),
      address: text(values.address),
      phone: text(values.phone),
      email: text(values.churchEmail),
      representative: text(values.representative),
      contact: null,
    };
    return { title: legalTextTitle(type), version: LEGAL_TEXT_VERSIONS[type], blocks: renderLegalText(type, { church, alfoli }) };
  };

  const limited = answered.error === TOO_MANY_ATTEMPTS_MESSAGE;

  return (
    <form action={send} method="post" noValidate className="flex flex-col gap-4">
      <header className="flex flex-col gap-2">
        <div className="flex items-center gap-2.5">
          <BrandMark className="size-9 rounded-[9px]" />
          <span className="font-serif text-xl font-bold">Alfolí</span>
        </div>
        <h1 className="font-serif text-[26px] leading-tight font-semibold">Registre su iglesia</h1>
        <p className="text-[15px] leading-[22px] text-muted-foreground">
          Lo hace el tesorero. Al terminar, la iglesia queda en revisión hasta que Alfolí la active; mientras tanto no se registra nada.
        </p>
      </header>

      {limited && <FormError error={answered.error} />}

      <Block title="1. La iglesia" text="Van en los avisos de privacidad de la iglesia y en la leyenda del sobre.">
        <Field id="churchName" label="Nombre de la iglesia" wide>
          <Input id="churchName" name="churchName" autoComplete="organization" value={values.churchName} onChange={set('churchName')} />
        </Field>
        <Field id="nit" label="NIT" optional help="Opcional. Si la iglesia no tiene personería jurídica, déjelo vacío." wide>
          <Input id="nit" name="nit" value={values.nit} onChange={set('nit')} />
        </Field>
        <Field id="city" label="Ciudad">
          <Input id="city" name="city" autoComplete="address-level2" value={values.city} onChange={set('city')} />
        </Field>
        <Field id="phone" label="Teléfono">
          <Input id="phone" name="phone" type="tel" autoComplete="tel" value={values.phone} onChange={set('phone')} />
        </Field>
        <Field id="address" label="Dirección" wide>
          <Input id="address" name="address" autoComplete="street-address" value={values.address} onChange={set('address')} />
        </Field>
        <Field id="churchEmail" label="Correo de la iglesia" wide>
          <Input id="churchEmail" name="churchEmail" type="email" value={values.churchEmail} onChange={set('churchEmail')} />
        </Field>
        <Field
          id="representative"
          label="Representante legal o pastor responsable"
          help="Si la iglesia no tiene personería jurídica, el pastor que la dirige."
          wide
        >
          <Input id="representative" name="representative" value={values.representative} onChange={set('representative')} />
        </Field>
      </Block>

      <Block
        title="2. Usted, el tesorero"
        text="Con este correo y esta clave entra a Alfolí. Un correo que ya tiene cuenta no puede registrar otra iglesia."
      >
        <Field id="name" label="Su nombre" wide>
          <Input id="name" name="name" autoComplete="name" value={values.name} onChange={set('name')} />
        </Field>
        <Field id="email" label="Su correo" help="Con él entra a Alfolí." error={emailError} wide>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            aria-invalid={emailError ? true : undefined}
            value={values.email}
            onChange={set('email')}
          />
        </Field>
        <Field id="password" label="Clave" help="Entre 8 y 128 caracteres." wide>
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={shown ? 'text' : 'password'}
              autoComplete="new-password"
              value={values.password}
              onChange={set('password')}
              className="pr-12"
            />
            <button
              type="button"
              aria-label={shown ? 'Ocultar la clave' : 'Mostrar la clave'}
              onClick={() => setShown(!shown)}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-lg text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
            >
              {shown ? <EyeOff aria-hidden="true" className="size-5" /> : <Eye aria-hidden="true" className="size-5" />}
            </button>
          </div>
        </Field>
      </Block>

      <section className="flex flex-col gap-3.5 rounded-2xl border bg-card p-4">
        <div>
          <h2 className="text-lg font-semibold">3. Los textos</h2>
          <p className="mt-1 text-sm leading-5 text-muted-foreground">
            Léalos y márquelos. Dos los acepta en nombre de la iglesia; el otro, por usted.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          {LEGAL_TEXT_TYPES.map((type) => {
            const missing = !checked.has(type) ? fields[type] : undefined;
            return (
              <div key={type} className="flex flex-col gap-0.5 rounded-[10px] bg-muted px-3 py-2.5">
                <label className="flex min-h-11 items-start gap-3 text-[15px] leading-[21px]">
                  <Checkbox
                    key={round.current}
                    name="text"
                    value={type}
                    checked={checked.has(type)}
                    onChange={() => toggle(type)}
                    aria-invalid={missing ? true : undefined}
                    className={cn('mt-0.5', missing && '[&>input]:border-2 [&>input]:border-destructive')}
                  />
                  <span>{CHECK_LABELS[type].text}</span>
                </label>
                <button
                  type="button"
                  onClick={() => setReading(type)}
                  className="ml-[34px] min-h-9 self-start rounded-md px-2 text-sm font-semibold text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
                >
                  Leer: {CHECK_LABELS[type].read}
                </button>
                {missing && (
                  <span role="alert" className="ml-[34px] text-[13px] leading-[18px] text-destructive">
                    {missing}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {!limited && <FormError error={answered.error} />}

      <Button type="submit" size="lg" disabled={!hydrated || pending} aria-busy={pending || undefined} className="w-full sm:min-w-65 sm:self-start">
        {pending && <Loader2 aria-hidden="true" className="animate-spin" />}
        {pending ? 'Registrando…' : 'Registrar la iglesia'}
      </Button>
      <p className="text-sm text-muted-foreground">
        ¿Ya tiene cuenta?{' '}
        <Link href="/login" className="font-semibold text-primary underline underline-offset-2">
          Entrar
        </Link>
      </p>

      {reading && <Reader card={readable(reading)} onClose={() => setReading(null)} />}
    </form>
  );
}
