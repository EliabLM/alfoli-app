import type { Metadata } from 'next';
import { SearchX } from 'lucide-react';
import { Card } from '@/components/ui/card';

export const metadata: Metadata = { title: 'Página no encontrada', robots: { index: false, follow: false } };

export default function PublicNotFound() {
  return (
    <Card className="mx-auto mt-6 flex max-w-sm flex-col items-center gap-3 p-6 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-warning-soft text-warning">
        <SearchX aria-hidden="true" className="size-7" />
      </span>
      <h1 className="font-serif text-[22px] font-semibold">No encontramos esta página</h1>
      <p className="leading-normal text-muted-foreground">Revise que la dirección esté bien escrita.</p>
    </Card>
  );
}
