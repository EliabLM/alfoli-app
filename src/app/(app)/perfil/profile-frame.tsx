import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { MORE_HREF } from '../navigation';

/**
 * Title of Perfil, shared by the screen and its "Cargando" and "No cargó"
 * states: a phone goes back to Más; a desktop explains what the screen holds.
 */
export function ProfileFrame({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex max-w-[1080px] flex-col gap-4 px-4 pt-2 pb-6 md:gap-5 md:px-8 md:pt-7 md:pb-12">
      <header className="flex flex-col items-start gap-0.5 md:gap-1">
        <Link
          href={MORE_HREF}
          className="-ml-1 inline-flex h-11 items-center gap-1 rounded-lg text-[15px] font-semibold text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 md:hidden"
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
          Más
        </Link>
        <h1 className="text-[28px] leading-[34px] font-semibold md:text-[32px] md:leading-[38px]">Perfil</h1>
        <p className="hidden text-sm text-muted-foreground md:block">Sus datos para entrar a Alfolí.</p>
      </header>
      {children}
    </main>
  );
}
