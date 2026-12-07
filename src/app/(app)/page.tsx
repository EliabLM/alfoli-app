import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { requireAppAccess } from '@/server/current';

const ROLE_LABEL = { TREASURER: 'Tesorero', PASTOR: 'Pastor' } as const;

export default async function HomePage() {
  const { user, church } = await requireAppAccess();

  return (
    <div>
      <main className="mx-auto max-w-5xl px-4 py-8">
        {church ? (
          <>
            <h1 className="text-[28px] leading-[34px] font-semibold break-words">{church.name}</h1>
            <p className="mt-1 text-muted-foreground">
              {user.name} · {ROLE_LABEL[church.role]}
            </p>
            {church.role === 'TREASURER' && (
              <p className="mt-6">
                <Button asChild variant="outline">
                  <a href="/privacidad/plantilla">
                    <Download aria-hidden="true" />
                    Descargar plantilla de autorización
                  </a>
                </Button>
              </p>
            )}
          </>
        ) : (
          <p className="text-muted-foreground">Su usuario no pertenece a ninguna iglesia. Pida acceso al tesorero.</p>
        )}
      </main>
    </div>
  );
}
