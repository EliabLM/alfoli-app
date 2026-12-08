import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronRight, FileText } from 'lucide-react';
import { ThemeSwitcher } from '@/components/theme';
import { Badge } from '@/components/ui/badge';
import { requireAppAccess } from '@/server/current';
import { NavIconOf } from '../app-nav';
import { navigationFor } from '../navigation';
import { SignOutButton } from '../sign-out-button';

export const metadata: Metadata = { title: 'Más · Alfolí' };

const ROW =
  'flex min-h-14 items-center gap-3 px-4 py-3 text-[15px] outline-none hover:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring/40';

/** What does not fit in the bottom bar. On a desktop the side menu already shows all of it. */
export default async function MorePage() {
  const { user, church } = await requireAppAccess();
  const { more } = navigationFor(church?.role ?? null);

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 sm:py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Más</h1>
      <p className="mt-1 text-muted-foreground">{church ? `${church.name} · ${user.name}` : user.name}</p>

      {church?.role === 'PASTOR' && (
        <div className="mt-6 flex items-center gap-3 rounded-xl border border-border bg-card p-3.5">
          <span aria-hidden="true" className="flex size-11 flex-none items-center justify-center rounded-full bg-info-soft text-[15px] font-bold text-info">
            {user.name
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((word) => word[0].toLocaleUpperCase('es'))
              .join('')}
          </span>
          <div className="flex min-w-0 flex-col items-start gap-1">
            <b className="text-base break-words">{user.name}</b>
            <Badge variant="info">Pastor · solo consulta</Badge>
          </div>
        </div>
      )}

      <section className="mt-6 flex flex-col gap-2">
        <h2 id="theme-heading" className="font-sans text-sm font-medium">
          Tema
        </h2>
        <ThemeSwitcher labelledBy="theme-heading" />
        <p className="text-[13px] text-muted-foreground">Sistema sigue el modo de este equipo. La elección queda guardada solo aquí.</p>
      </section>

      {more.length > 0 && (
        <ul className="mt-6 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {more.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className={ROW}>
                <NavIconOf icon={item.icon} className="size-5 text-muted-foreground" />
                <span className="flex-1">{item.label}</span>
                <ChevronRight aria-hidden="true" className="size-5 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {church?.role === 'TREASURER' && (
        <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          <li>
            <a href="/privacidad/plantilla" className={ROW}>
              <FileText aria-hidden="true" className="size-5 text-muted-foreground" />
              <span className="flex-1">Plantilla de autorización de datos</span>
              <ChevronRight aria-hidden="true" className="size-5 text-muted-foreground" />
            </a>
          </li>
        </ul>
      )}

      <div className="mt-6">
        <SignOutButton />
      </div>
    </main>
  );
}
