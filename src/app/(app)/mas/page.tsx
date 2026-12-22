import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronRight, CircleUserRound, FileText } from 'lucide-react';
import { exportFileName } from '@/domain/church-export';
import { localDate } from '@/domain/time';
import { Initials } from '@/components/initials';
import { ThemeSwitcher } from '@/components/theme';
import { Badge } from '@/components/ui/badge';
import { requireAppAccess } from '@/server/current';
import { getEnabledFlags } from '@/server/page-flags';
import { ExcelExportCard } from '../excel-export-card';
import { NavIconOf } from '../nav-icon';
import { navigationFor, PROFILE_HREF, ROLE_LABEL, type NavItem } from '../navigation';
import { UnsentBadge } from '../offline/unsent-badge';
import { UNSENT_HREF } from '../offline/unsent-path';
import { SignOutButton } from '../sign-out-button';

export const metadata: Metadata = { title: 'Más' };

const ROW =
  'flex min-h-14 items-center gap-3 px-4 py-3 text-[15px] outline-none hover:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring/40';

function SectionList({ items }: { items: NavItem[] }) {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
      {items.map((item) => (
        <li key={item.href}>
          <Link href={item.href} className={ROW}>
            <NavIconOf icon={item.icon} className="size-5 text-muted-foreground" />
            <span className="flex-1">{item.label}</span>
            {item.href === UNSENT_HREF && <UnsentBadge />}
            <ChevronRight aria-hidden="true" className="size-5 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function MorePage() {
  const { user, church } = await requireAppAccess();
  const enabled = await getEnabledFlags();
  const { more } = navigationFor(church?.role ?? null, enabled);
  const sections = more.filter((item) => !item.group);
  const groups = [...new Set(more.flatMap((item) => (item.group ? [item.group] : [])))];

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6 sm:py-8">
      <header>
        {church && <p className="text-[13px] text-muted-foreground">{church.name}</p>}
        <h1 className="text-2xl font-semibold tracking-tight">Más</h1>
      </header>

      <section aria-label="Su cuenta" className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex items-center gap-3 border-b border-border p-3.5">
          <Initials name={user.name} className="size-12 text-base" />
          <div className="flex min-w-0 flex-col items-start gap-0.5">
            <b className="text-base break-words">{user.name}</b>
            {church?.role === 'PASTOR' && <Badge variant="info">Pastor · solo consulta</Badge>}
            {church && (
              <span className="text-[13px] break-words text-muted-foreground">
                {church.role === 'PASTOR' ? church.name : `${ROLE_LABEL[church.role]} · ${church.name}`}
              </span>
            )}
            <span className="text-[13px] [overflow-wrap:anywhere] text-muted-foreground">{user.email}</span>
          </div>
        </div>
        <Link href={PROFILE_HREF} className={ROW}>
          <CircleUserRound aria-hidden="true" className="size-5 text-muted-foreground" />
          <span className="flex-1 font-semibold">Perfil</span>
          <ChevronRight aria-hidden="true" className="size-5 text-muted-foreground" />
        </Link>
      </section>

      <section className="flex flex-col gap-2">
        <h2 id="theme-heading" className="font-sans text-sm font-medium">
          Tema
        </h2>
        <ThemeSwitcher labelledBy="theme-heading" />
        <p className="text-[13px] text-muted-foreground">Sistema sigue el modo de este celular. La elección queda guardada solo aquí.</p>
      </section>

      {sections.length > 0 && <SectionList items={sections} />}

      {groups.map((group, index) => (
        <section key={group} aria-labelledby={`more-group-${index}`} className="flex flex-col gap-2">
          <h2 id={`more-group-${index}`} className="font-sans text-sm font-medium">
            {group}
          </h2>
          <SectionList items={more.filter((item) => item.group === group)} />
        </section>
      ))}

      {church && enabled.has('excel-export') && <ExcelExportCard fileName={exportFileName(church.name, localDate(new Date()))} />}

      {church?.role === 'TREASURER' && !enabled.has('legal-texts') && (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          <li>
            <a href="/privacidad/plantilla" className={ROW}>
              <FileText aria-hidden="true" className="size-5 text-muted-foreground" />
              <span className="flex-1">Plantilla de autorización de datos</span>
              <ChevronRight aria-hidden="true" className="size-5 text-muted-foreground" />
            </a>
          </li>
        </ul>
      )}

      <SignOutButton />
    </main>
  );
}
