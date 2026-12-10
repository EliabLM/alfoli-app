import { Download } from 'lucide-react';
import { BrandMark } from '@/components/brand-mark';
import { Button } from '@/components/ui/button';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getHome } from '@/server/treasury';
import { ROLE_LABEL } from '../navigation';
import { NextMeetingBlock } from './next-meeting';

/**
 * The home page (Inicio) of the Design (spec 181): what is next and how the
 * church stands. It lives in the `(home)` group so that its loading and error
 * screens cover it alone and not the sections under (app).
 */
export default async function HomePage() {
  const { user, church } = await requireAppAccess();
  if (!church) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-8">
        <p className="text-muted-foreground">Su usuario no pertenece a ninguna iglesia. Pida acceso al tesorero.</p>
      </main>
    );
  }
  const { nextMeeting, canWrite } = await getHome(getDb(), user.id);

  return (
    <main className="mx-auto flex max-w-[1120px] flex-col gap-3.5 px-4 pt-4 pb-6 md:gap-5 md:px-10 md:pt-8 md:pb-14">
      <header className="flex items-center gap-2.5">
        <BrandMark className="size-9 rounded-[9px] md:hidden" />
        <div className="flex min-w-0 flex-col md:gap-0.5">
          <h1 className="text-[22px] leading-7 font-semibold break-words md:text-[32px] md:leading-[38px]">{church.name}</h1>
          <span className="text-[13px] text-muted-foreground md:text-sm">
            {user.name} · {ROLE_LABEL[church.role]}
          </span>
        </div>
      </header>
      {/* Two columns on a desktop, read in the same order; one on a phone (Design, decision 2). */}
      <div className="grid items-start gap-3.5 md:grid-cols-[repeat(auto-fit,minmax(420px,1fr))] md:gap-5">
        <NextMeetingBlock nextMeeting={nextMeeting} canWrite={canWrite} />
      </div>
      {church.role === 'TREASURER' && (
        <p>
          <Button asChild variant="outline">
            <a href="/privacidad/plantilla">
              <Download aria-hidden="true" />
              Descargar plantilla de autorización
            </a>
          </Button>
        </p>
      )}
    </main>
  );
}
