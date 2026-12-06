import { requireAppAccess } from '@/server/current';
import { AppHeader } from './app-header';

const ROLE_LABEL = { TREASURER: 'Tesorero', PASTOR: 'Pastor' } as const;

export default async function HomePage() {
  const { user, church } = await requireAppAccess();

  return (
    <div className="min-h-dvh">
      <AppHeader />
      <main className="mx-auto max-w-5xl px-4 py-8">
        {church ? (
          <>
            <h1 className="text-2xl font-semibold tracking-tight break-words">{church.name}</h1>
            <p className="mt-1 text-muted-foreground">
              {user.name} · {ROLE_LABEL[church.role]}
            </p>
            {church.role === 'TREASURER' && (
              <p className="mt-6">
                <a
                  href="/privacidad/plantilla"
                  className="inline-block rounded-lg border border-input px-4 py-2.5 text-base font-medium hover:bg-muted"
                >
                  Descargar plantilla de autorización
                </a>
              </p>
            )}
          </>
        ) : (
          <p className="text-muted-foreground">Tu usuario no pertenece a ninguna iglesia. Pide acceso al tesorero.</p>
        )}
      </main>
    </div>
  );
}
