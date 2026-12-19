'use client';

import { Loader2, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { AcceptedTextLine, LegalBlock } from '@/domain/legal-texts';
import { BrandMark } from '@/components/brand-mark';
import { Button } from '@/components/ui/button';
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

export function ChurchStatusScreen({ status, churchName, registeredOn, withdrawnOn, purgeOn }: ChurchStatusScreenProps) {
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
        </>
      ) : (
        <>
          <h1 className="font-serif text-[28px] leading-tight font-semibold [overflow-wrap:anywhere]">{churchName} ya no usa Alfolí</h1>
          {withdrawnOn && <p className="text-base leading-normal">La iglesia dejó Alfolí el {withdrawnOn}.</p>}
          {purgeOn && (
            <p className="text-base leading-normal">
              Sus datos se borran el {purgeOn}. Si fue un error, el representante puede pedir que la reactiven antes de esa fecha.
            </p>
          )}
        </>
      )}
      <SignOutButton label="Salir" />
    </main>
  );
}
