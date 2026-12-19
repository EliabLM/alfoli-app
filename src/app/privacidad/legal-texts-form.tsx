'use client';

import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert } from '@/components/ui/alert';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { FormError } from '@/components/ui/form-error';
import {
  legalTextPublished,
  planLegalAcceptance,
  type LegalBlock,
  type LegalRole,
  type LegalTextCard,
  type LegalTextType,
  type Segment,
} from '@/domain/legal-texts';
import { cn } from '@/lib/utils';
import { INITIAL_FORM_STATE } from '../(app)/form-state';
import { orOffline } from '../(app)/or-offline';
import { useFormAction } from '../(app)/use-form-action';
import { LegalBlocks, Segments } from './legal-segments';

export type LegalCardView = LegalTextCard & {
  accepted: boolean;
  isNew: boolean;
  acceptedOn: string | null;
  label: Segment[];
  blocks: LegalBlock[];
};

export type LegalTextsMode = 'accept' | 'understood' | 'read';

export type LegalTextsFormProps = {
  mode: LegalTextsMode;
  role: LegalRole;
  churchName: string;
  cards: LegalCardView[];
  missingData: string[];
  accept: (marked: LegalTextType[]) => Promise<string | null>;
  understood: () => Promise<void>;
};

const CHANGED: Record<LegalTextType, string> = {
  TERMS: 'Cambiaron los términos de servicio y el contrato de transmisión.',
  ALFOLI_NOTICE: 'Cambió el aviso de privacidad de Alfolí.',
  CHURCH_NOTICE: 'Cambió el aviso de privacidad de la iglesia.',
};

function heading(props: LegalTextsFormProps, pending: LegalCardView[]): { title: string; text: string; button: string } {
  const { mode, role, churchName, cards } = props;
  if (mode === 'read') {
    return { title: 'Textos legales', text: 'Los textos vigentes de Alfolí y de su iglesia. Puede leerlos cuando quiera.', button: '' };
  }
  if (mode === 'understood' || role === 'PASTOR') {
    return {
      title: 'Textos de Alfolí y de su iglesia',
      text: 'Léalos una vez. Usted no acepta nada: los acepta el tesorero en nombre de la iglesia. Puede volver a ellos en Más.',
      button: 'Entendido',
    };
  }
  if (pending.length === cards.length) {
    return {
      title: 'Antes de empezar',
      text: `Para usar Alfolí, acepte estos tres textos. Dos los acepta en nombre de ${churchName}; el otro, por usted.`,
      button: 'Aceptar y continuar',
    };
  }
  if (pending.length === 1) {
    return {
      title: 'Cambió un texto',
      text: `${CHANGED[pending[0].type]} Léalo y acéptelo para seguir; los otros dos siguen aceptados.`,
      button: 'Aceptar la versión nueva',
    };
  }
  return {
    title: 'Cambiaron dos textos',
    text: 'Léalos y acéptelos para seguir; el otro sigue aceptado.',
    button: 'Aceptar las versiones nuevas',
  };
}

export function Reader({ card, onClose }: { card: Pick<LegalCardView, 'title' | 'version' | 'blocks'>; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="h-[calc(100dvh-1.5rem)] max-h-none content-start grid-rows-[auto_minmax(0,1fr)_auto] sm:h-[85dvh] sm:max-w-2xl" closeLabel="Cerrar el texto">
        <div className="pr-10">
          <DialogTitle>{card.title}</DialogTitle>
          <DialogDescription>{legalTextPublished(card.version)}</DialogDescription>
        </div>
        <div className="min-h-0 overflow-y-auto pr-1">
          <LegalBlocks blocks={card.blocks.filter((block, index) => !(index === 0 && block.kind === 'heading'))} />
        </div>
        <DialogClose asChild>
          <Button type="button" variant="outline" size="lg" className="w-full">
            Volver
          </Button>
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}

export function LegalTextsForm(props: LegalTextsFormProps) {
  const { mode, cards, missingData, accept, understood } = props;
  const [checked, setChecked] = useState<ReadonlySet<LegalTextType>>(new Set());
  const [tried, setTried] = useState(false);
  const [reading, setReading] = useState<LegalTextType | null>(null);

  const pending = cards.filter((card) => !card.accepted);
  const asked = mode === 'accept' ? pending : [];
  const marked = asked.filter((card) => checked.has(card.type)).map((card) => card.type);
  const plan = planLegalAcceptance({ pending: asked.map((card) => card.type), marked, churchName: props.churchName });
  const unmarked = tried && !plan.ok;
  const head = heading(props, pending);

  const send = orOffline(async () => {
    setTried(true);
    if (!plan.ok) return INITIAL_FORM_STATE;
    const error = await accept(plan.types);
    return error ? { error, done: 0 } : INITIAL_FORM_STATE;
  });
  const confirm = orOffline(async () => {
    await understood();
    return INITIAL_FORM_STATE;
  });
  const [acceptState, acceptAction] = useFormAction(send, { form: 'privacy-accept' });
  const [understoodState, understoodAction] = useFormAction(confirm, { form: 'privacy-accept' });

  const toggle = (type: LegalTextType) =>
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });

  const open = cards.find((card) => card.type === reading);
  const action = mode === 'accept' ? acceptAction : understoodAction;

  return (
    <form action={action} className="mt-2 flex flex-col gap-4">
      <header className="flex flex-col gap-2">
        <h1 className="text-[28px] leading-[34px] font-semibold">{head.title}</h1>
        <p className="text-[15px] leading-[22px] text-muted-foreground">{head.text}</p>
      </header>

      {mode === 'accept' && missingData.length > 0 && (
        <Alert variant="warning">
          Faltan datos de su iglesia: {missingData.join(', ')}. Complételos en Más → Datos de la iglesia después de aceptar; los textos se llenan con ellos.
        </Alert>
      )}

      {cards.map((card) => {
        const asking = mode === 'accept' && !card.accepted;
        const invalid = asking && tried && !checked.has(card.type);
        return (
          <section
            key={card.type}
            data-invalid={invalid ? 'true' : undefined}
            className={cn('flex flex-col gap-2.5 rounded-[14px] border bg-card p-3.5', invalid ? 'border-destructive' : 'border-border')}
          >
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {card.isNew && <Badge variant="info">Versión nueva</Badge>}
                <span className="text-xs text-muted-foreground">
                  {legalTextPublished(card.version)} · {card.acceptedBy === 'church' ? 'Lo acepta la iglesia' : 'Lo acepta usted'}
                </span>
              </div>
              <h2 className="text-[17px] leading-[23px] font-semibold">{card.title}</h2>
            </div>
            <p className="text-sm leading-5 text-muted-foreground">{card.summary}</p>
            <Button type="button" variant="ghost" size="sm" className="-ml-2 self-start text-primary" onClick={() => setReading(card.type)}>
              <BookOpen aria-hidden="true" />
              Leer el texto completo
              <span className="sr-only">: {card.title}</span>
            </Button>
            {asking && (
              <label className="flex min-h-11 items-start gap-3 text-[15px] leading-[22px]">
                <Checkbox
                  name="text"
                  value={card.type}
                  checked={checked.has(card.type)}
                  onChange={() => toggle(card.type)}
                  className={cn('mt-0.5', invalid && '[&>input]:border-2 [&>input]:border-destructive')}
                />
                <span>
                  <Segments segments={card.label} />
                </span>
              </label>
            )}
            {mode !== 'understood' && card.accepted && card.acceptedOn && (
              <p className="text-[13px] text-muted-foreground">{`Aceptado el ${card.acceptedOn} · versión ${card.version}`}</p>
            )}
          </section>
        );
      })}

      {unmarked && !plan.ok && (
        <Alert variant="destructive" role="alert">
          {plan.errors.join(' ')}
        </Alert>
      )}
      <FormError error={mode === 'accept' ? acceptState.error : understoodState.error} />

      {mode !== 'read' && (
        <>
          <Button type="submit" size="lg" className="w-full sm:w-auto sm:self-start">
            {head.button}
          </Button>
          {mode === 'accept' && (
            <p className="text-[13px] leading-[18px] text-muted-foreground">
              Alfolí guarda quién aceptó, qué versión y cuándo. Puede volver a leerlos en Más → Textos legales.
            </p>
          )}
        </>
      )}

      {open && <Reader card={open} onClose={() => setReading(null)} />}
    </form>
  );
}
