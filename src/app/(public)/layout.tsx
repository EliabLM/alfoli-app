import Link from 'next/link';
import { BrandMark } from '@/components/brand-mark';
import { ALFOLI_NOTICE_PATH, TERMS_PATH } from '@/domain/public-pages';

export default function PublicLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4 py-6 sm:py-10">
      <header className="flex items-center gap-2.5 pb-6">
        <BrandMark className="size-8 rounded-lg" />
        <span className="text-lg font-bold">Alfolí</span>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="mt-10 flex flex-col gap-1 border-t border-border pt-4 text-[13px] text-muted-foreground print:hidden">
        <span>Publicado con Alfolí</span>
        <span>
          <Link href={TERMS_PATH} className="underline underline-offset-2">
            Términos de servicio
          </Link>
          {' · '}
          <Link href={ALFOLI_NOTICE_PATH} className="underline underline-offset-2">
            Aviso de privacidad
          </Link>
        </span>
      </footer>
    </div>
  );
}
