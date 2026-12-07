import Link from 'next/link';
import { SignOutButton } from './sign-out-button';

const LINKS = [
  { href: '/', label: 'Inicio' },
  { href: '/libro', label: 'Libro' },
  { href: '/conciliacion', label: 'Conciliar' },
  { href: '/fondos', label: 'Fondos' },
  { href: '/ministerios', label: 'Ministerios' },
  { href: '/rubros', label: 'Rubros' },
  { href: '/miembros', label: 'Miembros' },
];

export function AppHeader() {
  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
        <nav className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-semibold">Alfolí</span>
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="text-sm text-muted-foreground hover:text-foreground">
              {link.label}
            </Link>
          ))}
        </nav>
        <SignOutButton />
      </div>
    </header>
  );
}
