'use client';

import { BookOpen, FileText, Loader2, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { AcceptedTextLine, LegalBlock } from '@/domain/legal-texts';
import { BrandMark } from '@/components/brand-mark';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Reader } from '../privacidad/legal-texts-form';
import { SignOutButton } from './sign-out-button';

export type ChurchStatusScreenProps = {
  status: 'PENDING' | 'WITHDRAWN';
  churchName: string;
  registeredOn: string | null;
  withdrawnOn: string | null;
  purgeOn: string | null;
  acceptedTexts?: AcceptedTextView[] | null;
  alfoliEmail?: string | null;
  excelDelivered?: boolean;
};

export type AcceptedTextView = AcceptedTextLine & { blocks: LegalBlock[] | null };

const CHECK_MS = 1500;

function CheckAgainButton() {
  const router = useRouter();
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    if (!checking) return;
    const timer = setTimeout(() => setChecking(false), CHECK_MS);
    return () => clearTimeout(timer);
  }, [checking]);
  const check = () => {
    setChecking(true);
    router.refresh();
  };

  return (
    <Button type="button" size="lg" disabled={checking} onClick={check}>
      {checking ? <Loader2 aria-hidden="true" className="animate-spin" /> : <RefreshCw aria-hidden="true" />}
      {checking ? 'Revisando…' : 'Revisar de nuevo'}
    </Button>
  );
}

function AcceptedTexts({ texts }: { texts: AcceptedTextView[] }) {
  const [open, setOpen] = useState(false);
  const [reading, setReading] = useState<AcceptedTextView['type'] | null>(null);
  const card = texts.find((text) => text.type === reading);

  return (
    <>
      <Button type="button" size="lg" variant="outline" onClick={() => setOpen(true)}>
        <FileText aria-hidden="true" />
        Ver los textos que aceptó
      </Button>
      <Dialog open={open && !card} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85dvh]" closeLabel="Cerrar los textos">
          <div className="pr-10">
            <DialogTitle>Textos que aceptó</DialogTitle>
            <DialogDescription>Alfolí guarda quién aceptó, qué versión y cuándo.</DialogDescription>
          </div>
          <ul className="flex flex-col gap-3">
            {texts.map((text) => (
              <li key={text.type} className="flex flex-col gap-1.5 rounded-[14px] border border-border bg-card p-3.5">
                <h3 className="text-base leading-6 font-semibold [overflow-wrap:anywhere]">{text.title}</h3>
                <p className="text-[13px] text-muted-foreground">{`Versión ${text.version} · Aceptado el ${text.acceptedOn}`}</p>
                {text.readable && text.blocks ? (
                  <Button type="button" variant="ghost" size="sm" className="-ml-2 self-start text-primary" onClick={() => setReading(text.type)}>
                    <BookOpen aria-hidden="true" />
                    Leer el texto completo
                    <span className="sr-only">: {text.title}</span>
                  </Button>
                ) : (
                  <p className="text-[13px] text-muted-foreground">
                    La versión {text.version} ya no está disponible para leer aquí; la vigente es la versión {text.currentVersion}.
                  </p>
                )}
              </li>
            ))}
          </ul>
          <DialogClose asChild>
            <Button type="button" variant="outline" size="lg" className="w-full">
              Cerrar
            </Button>
          </DialogClose>
        </DialogContent>
      </Dialog>
      {open && card?.blocks && <Reader card={{ title: card.title, version: card.version, blocks: card.blocks }} onClose={() => setReading(null)} />}
    </>
  );
}

export function ChurchStatusScreen({
  status,
  churchName,
  registeredOn,
  withdrawnOn,
  purgeOn,
  acceptedTexts = null,
  alfoliEmail = null,
  excelDelivered = false,
}: ChurchStatusScreenProps) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col justify-center gap-5 px-4 py-10">
      <BrandMark className="size-12 rounded-xl" />
      {status === 'PENDING' ? (
        <>
          <h1 className="font-serif text-[28px] leading-tight font-semibold">Su iglesia está en revisión</h1>
          <p className="text-base leading-normal">
            {registeredOn ? 'Registramos ' : 'Alfolí está revisando el registro de '}
            <b className="[overflow-wrap:anywhere]">{churchName}</b>
            {registeredOn && ` el ${registeredOn}`}. Cuando Alfolí la active, podrá registrar movimientos e invitar a los pastores.
          </p>
          <p className="text-sm text-muted-foreground">
            No tiene que hacer nada más. Vuelva a entrar más tarde: al activarla, la app lo lleva a Inicio.
          </p>
          <CheckAgainButton />
          {acceptedTexts && acceptedTexts.length > 0 && <AcceptedTexts texts={acceptedTexts} />}
        </>
      ) : (
        <>
          <h1 className="font-serif text-[28px] leading-tight font-semibold [overflow-wrap:anywhere]">{churchName} ya no usa Alfolí</h1>
          {withdrawnOn && <p className="text-base leading-normal">La iglesia dejó Alfolí el {withdrawnOn}.</p>}
          {excelDelivered && <p className="text-base leading-normal">Alfolí le entregó su libro completo en Excel.</p>}
          {purgeOn && (
            <p className="text-base leading-normal">
              Sus datos se borran el {purgeOn}. Si fue un error, el representante puede pedir que la reactiven antes de esa fecha
              {alfoliEmail ? (
                <>
                  {' '}
                  escribiendo a{' '}
                  <a href={`mailto:${alfoliEmail}`} className="font-medium text-primary underline underline-offset-2 [overflow-wrap:anywhere]">
                    {alfoliEmail}
                  </a>
                </>
              ) : null}
              .
            </p>
          )}
        </>
      )}
      <SignOutButton label="Salir" />
    </main>
  );
}
