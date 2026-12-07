import type { Metadata } from 'next';
import Link from 'next/link';
import { SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export const metadata: Metadata = { title: 'Página no encontrada · Alfolí' };

/**
 * Any address that leads nowhere, and every `notFound()` of the app. It is the
 * root one, so it shows with or without a session and reads no data; the book
 * sends a visitor without session to the login.
 */
export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-4 py-10">
      <Card className="flex flex-col items-center gap-3 p-6 text-center">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-warning-soft text-warning">
          <SearchX aria-hidden="true" className="size-7" />
        </span>
        <h1 className="font-serif text-[22px] font-semibold">No encontramos esta página</h1>
        <p className="leading-normal text-muted-foreground">Revise que la dirección esté bien escrita.</p>
        <Button asChild size="lg" className="mt-2 w-full">
          <Link href="/libro">Volver al Libro</Link>
        </Button>
      </Card>
    </main>
  );
}
