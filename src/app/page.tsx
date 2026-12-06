import { redirect } from 'next/navigation';
import { getCurrentChurch } from '@/server/current';
import { SignOutButton } from './sign-out-button';

const ROLE_LABEL = { TREASURER: 'Tesorero', PASTOR: 'Pastor' } as const;

export default async function HomePage() {
  const current = await getCurrentChurch();
  if (!current) redirect('/login');
  const { user, church } = current;

  return (
    <div className="min-h-dvh">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <span className="font-semibold">Alfolí</span>
          <SignOutButton />
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">
        {church ? (
          <>
            <h1 className="text-2xl font-semibold tracking-tight break-words">{church.name}</h1>
            <p className="mt-1 text-stone-600">
              {user.name} · {ROLE_LABEL[church.role]}
            </p>
          </>
        ) : (
          <p className="text-stone-700">Tu usuario no pertenece a ninguna iglesia. Pide acceso al tesorero.</p>
        )}
      </main>
    </div>
  );
}
