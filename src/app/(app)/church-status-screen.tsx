'use client';

import { BrandMark } from '@/components/brand-mark';
import { SignOutButton } from './sign-out-button';

export type ChurchStatusScreenProps = {
  status: 'PENDING' | 'WITHDRAWN';
  churchName: string;
  registeredOn: string | null;
  withdrawnOn: string | null;
  purgeOn: string | null;
};

export function ChurchStatusScreen({ status, churchName, withdrawnOn, purgeOn }: ChurchStatusScreenProps) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col justify-center gap-5 px-4 py-10">
      <BrandMark className="size-12 rounded-xl" />
      {status === 'PENDING' ? (
        <>
          <h1 className="font-serif text-[28px] leading-tight font-semibold">Su iglesia está en revisión</h1>
          <p className="text-base leading-normal">
            Alfolí está revisando el registro de <b className="[overflow-wrap:anywhere]">{churchName}</b>. Cuando la active, podrá registrar
            movimientos e invitar a los pastores.
          </p>
          <p className="text-sm text-muted-foreground">No tiene que hacer nada más. Vuelva a entrar más tarde.</p>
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
