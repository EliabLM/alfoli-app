'use client';

import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';

/** Closes the session and goes to the login. */
export function useSignOut(): () => Promise<void> {
  const router = useRouter();
  return async function signOut() {
    await authClient.signOut();
    router.replace('/login');
    router.refresh();
  };
}

/** «Salir» of Más on a phone. The side menu has its own «Cerrar sesión». */
export function SignOutButton() {
  const signOut = useSignOut();

  return (
    <Button type="button" variant="outline" onClick={signOut}>
      Salir
    </Button>
  );
}
