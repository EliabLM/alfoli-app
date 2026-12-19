import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { ALFOLI_NOTICE_PATH, TERMS_PATH } from '@/domain/public-pages';
import { getDb } from '@/server/db';
import { flags } from '@/server/flags';

export async function SignupOffer() {
  const [signup, legalPages] = await Promise.all([
    flags.isPublicEnabled(getDb(), 'church-signup'),
    flags.isPublicEnabled(getDb(), 'public-legal-pages'),
  ]);
  if (!signup && !legalPages) return null;

  return (
    <div className="mt-8 flex flex-col gap-3 border-t border-border pt-4">
      {signup && (
        <>
          <span className="text-sm text-muted-foreground">¿Su iglesia todavía no usa Alfolí?</span>
          <Button asChild variant="outline" size="lg" className="w-full">
            <Link href="/registro">Registrar una iglesia</Link>
          </Button>
        </>
      )}
      {legalPages && (
        <span className="text-[13px] text-muted-foreground">
          <Link href={TERMS_PATH} className="underline underline-offset-2">
            Términos de servicio
          </Link>
          {' · '}
          <Link href={ALFOLI_NOTICE_PATH} className="underline underline-offset-2">
            Aviso de privacidad
          </Link>
        </span>
      )}
    </div>
  );
}
