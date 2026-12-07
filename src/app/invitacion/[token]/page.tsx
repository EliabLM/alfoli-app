import type { Metadata } from 'next';
import Link from 'next/link';
import { Clock, Landmark } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { getDb } from '@/server/db';
import { findInvitation } from '@/server/treasury';
import { acceptInvitationAction } from './actions';
import { AcceptForm } from './accept-form';

export const metadata: Metadata = { title: 'Invitación · Alfolí' };

function Brand() {
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
        <Landmark aria-hidden="true" className="size-6" />
      </span>
      <span className="font-serif text-xl font-bold">Alfolí</span>
    </div>
  );
}

/**
 * The page of the link of an invitation. The visitor has no account yet, so it
 * lives outside the (app) group (and outside its gate); the token of the link
 * is the only thing that opens it, and the service reads just that invitation.
 */
export default async function InvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invitation = await findInvitation(getDb(), token);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-4 py-10">
      <Brand />
      {invitation?.status === 'pending' ? (
        <>
          <h1 className="mt-6 font-serif text-[26px] leading-tight font-semibold break-words">
            Entre a las cuentas de {invitation.churchName}
          </h1>
          <p className="mt-3 leading-normal text-muted-foreground">
            {invitation.invitedBy} le dio acceso de pastor. Va a poder ver el libro, las actas y la bitácora, sin poder cambiar
            nada.
          </p>
          <AcceptForm email={invitation.email} action={acceptInvitationAction.bind(null, token)} />
        </>
      ) : (
        <Card className="mt-10 flex flex-col items-center gap-3 p-6 text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-warning-soft text-warning">
            <Clock aria-hidden="true" className="size-7" />
          </span>
          <h1 className="font-serif text-[22px] font-semibold">Esta invitación ya no sirve</h1>
          <p className="leading-normal text-muted-foreground">
            Venció o ya se usó. Pídale al tesorero que le envíe una nueva. Si ya creó su clave, entre con su correo.
          </p>
          <Button asChild size="lg" className="mt-2 w-full">
            <Link href="/login">Ir a entrar</Link>
          </Button>
        </Card>
      )}
    </main>
  );
}
